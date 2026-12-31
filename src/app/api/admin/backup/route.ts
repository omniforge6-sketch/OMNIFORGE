import { NextRequest, NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { FieldPath, type Firestore } from "firebase-admin/firestore";
import { getAdminDb, requireRole } from "@/lib/firebase/admin";
import { buildBackpressureResponse, checkRateLimit } from "@/lib/rate-limit";
import {
  BackpressureOverloadError,
  withBackpressureLimit,
} from "@/lib/resilience";
import {
  attachObservabilityHeaders,
  getRequestId,
  logServerEvent,
  safeApiError,
} from "@/lib/server-logger";
import { parseJsonObject } from "@/lib/validation";

const BACKUP_COLLECTIONS = [
  "site_settings",
  "services",
  "products",
  "orders",
  "projects",
  "leads",
  "feedback",
  "role_assignments",
  "users",
  "deliverables",
  "project_messages",
  "broadcasts",
  "admin_notifications",
  "system_config",
] as const;

type BackupCollectionName = (typeof BACKUP_COLLECTIONS)[number];

async function exportCollectionPaged(
  db: Firestore,
  collectionName: BackupCollectionName,
  maxDocsPerCollection = 2500
): Promise<Array<{ id: string; data: Record<string, unknown> }>> {
  const pageSize = 500;
  const rows: Array<{ id: string; data: Record<string, unknown> }> = [];
  let lastDoc: FirebaseFirestore.QueryDocumentSnapshot | null = null;

  while (rows.length < maxDocsPerCollection) {
    let q = db
      .collection(collectionName)
      .orderBy(FieldPath.documentId())
      .limit(Math.min(pageSize, maxDocsPerCollection - rows.length));
    if (lastDoc) {
      q = q.startAfter(lastDoc);
    }
    const snap = await q.get();
    if (snap.empty) break;
    for (const d of snap.docs) {
      rows.push({
        id: d.id,
        data: d.data() as Record<string, unknown>,
      });
    }
    if (snap.docs.length < pageSize) break;
    lastDoc = snap.docs[snap.docs.length - 1];
  }

  return rows;
}

function buildSnapshotEnvelope(
  collectionsData: Record<string, Array<{ id: string; data: Record<string, unknown> }>>,
  createdBy: string,
  createdAt: string
) {
  const counts: Record<string, number> = {};
  let totalDocuments = 0;
  for (const col of BACKUP_COLLECTIONS) {
    const len = (collectionsData[col] || []).length;
    counts[col] = len;
    totalDocuments += len;
  }

  const canonicalPayload = JSON.stringify({
    schemaVersion: 1,
    createdAt,
    createdBy,
    collections: collectionsData,
  });

  const sha256 = createHash("sha256").update(canonicalPayload, "utf8").digest("hex");

  return {
    snapshot: {
      schemaVersion: 1,
      createdAt,
      createdBy,
      totalDocuments,
      counts,
      sha256,
      collections: collectionsData,
    },
    counts,
    totalDocuments,
    sha256,
  };
}

export async function GET(req: NextRequest) {
  const startedAt = Date.now();
  const reqId = getRequestId(req);
  const authResult = await requireRole(req, ["admin"]);
  if (authResult.errorResponse) return authResult.errorResponse;

  const db = getAdminDb();
  if (!db) {
    return attachObservabilityHeaders(
      NextResponse.json({ error: "Database unavailable." }, { status: 503 }),
      startedAt,
      reqId
    );
  }

  const mode = req.nextUrl.searchParams.get("mode") || "manifests";

  try {
    if (mode === "export") {
      const rl = await checkRateLimit({
        bucket: "admin-backup-export",
        identifier: authResult.user.uid,
        limit: 10,
        windowMs: 15 * 60_000,
      });
      if (!rl.allowed) return attachObservabilityHeaders(rl.response, startedAt, reqId);

      const results = await withBackpressureLimit("admin-backup-export", 2, () =>
        Promise.all(
          BACKUP_COLLECTIONS.map(async (col) => ({
            col,
            docs: await exportCollectionPaged(db, col),
          }))
        )
      );
      const collectionsData: Record<
        string,
        Array<{ id: string; data: Record<string, unknown> }>
      > = {};
      for (const item of results) {
        collectionsData[item.col] = item.docs;
      }

      const now = new Date().toISOString();
      const { snapshot, counts, totalDocuments, sha256 } = buildSnapshotEnvelope(
        collectionsData,
        authResult.user.email,
        now
      );

      await db.collection("system_backups").add({
        createdAt: now,
        createdBy: authResult.user.email,
        type: "manual_export",
        totalDocuments,
        counts,
        sha256,
      });

      logServerEvent("INFO", "firestore_backup_exported", {
        requestId: reqId,
        actorUid: authResult.user.uid,
        totalDocuments,
        sha256,
      });

      const body = JSON.stringify(snapshot, null, 2);
      const res = new NextResponse(body, {
        status: 200,
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Content-Disposition": `attachment; filename="omniforge-backup-${now.slice(0, 10)}.json"`,
          "Cache-Control": "no-store",
        },
      });
      return attachObservabilityHeaders(res, startedAt, reqId);
    }

    const manifestsSnap = await db
      .collection("system_backups")
      .orderBy("createdAt", "desc")
      .limit(15)
      .get();

    const manifests = manifestsSnap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Record<string, unknown>),
    }));

    return attachObservabilityHeaders(
      NextResponse.json({
        manifests,
        collections: BACKUP_COLLECTIONS,
      }),
      startedAt,
      reqId
    );
  } catch (err) {
    if (err instanceof BackpressureOverloadError) {
      return attachObservabilityHeaders(
        buildBackpressureResponse(err),
        startedAt,
        reqId
      );
    }
    return safeApiError(err, "Failed to process backup request.", {
      route: "/api/admin/backup:GET",
      req,
      actorUid: authResult.user.uid,
      requestId: reqId,
    });
  }
}

export async function POST(req: NextRequest) {
  const startedAt = Date.now();
  const reqId = getRequestId(req);
  const authResult = await requireRole(req, ["admin"]);
  if (authResult.errorResponse) return authResult.errorResponse;

  const db = getAdminDb();
  if (!db) {
    return attachObservabilityHeaders(
      NextResponse.json({ error: "Database unavailable." }, { status: 503 }),
      startedAt,
      reqId
    );
  }

  const rl = await checkRateLimit({
    bucket: "admin-backup-post",
    identifier: authResult.user.uid,
    limit: 12,
    windowMs: 15 * 60_000,
  });
  if (!rl.allowed) return attachObservabilityHeaders(rl.response, startedAt, reqId);

  const parsed = await parseJsonObject(req, 5 * 1024 * 1024);
  if (parsed.errorResponse) return parsed.errorResponse;
  const body = parsed.data;

  try {
    const action = String(body.action || "snapshot").trim();

    if (action === "verify_checksum") {
      const snapshot = body.snapshot as
        | {
            schemaVersion?: unknown;
            createdAt?: unknown;
            createdBy?: unknown;
            sha256?: unknown;
            collections?: unknown;
          }
        | undefined;

      if (
        !snapshot ||
        typeof snapshot !== "object" ||
        typeof snapshot.sha256 !== "string" ||
        !snapshot.collections ||
        typeof snapshot.collections !== "object" ||
        typeof snapshot.createdAt !== "string" ||
        typeof snapshot.createdBy !== "string"
      ) {
        return attachObservabilityHeaders(
          NextResponse.json(
            { error: "Invalid backup snapshot JSON structure." },
            { status: 400 }
          ),
          startedAt,
          reqId
        );
      }

      const canonicalPayload = JSON.stringify({
        schemaVersion: Number(snapshot.schemaVersion ?? 1),
        createdAt: snapshot.createdAt,
        createdBy: snapshot.createdBy,
        collections: snapshot.collections,
      });
      const computedSha256 = createHash("sha256")
        .update(canonicalPayload, "utf8")
        .digest("hex");

      const valid = computedSha256 === snapshot.sha256.trim().toLowerCase();
      return attachObservabilityHeaders(
        NextResponse.json({
          ok: true,
          valid,
          expectedSha256: snapshot.sha256,
          computedSha256,
        }),
        startedAt,
        reqId
      );
    }

    const results = await Promise.all(
      BACKUP_COLLECTIONS.map(async (col) => ({
        col,
        docs: await exportCollectionPaged(db, col),
      }))
    );
    const collectionsData: Record<
      string,
      Array<{ id: string; data: Record<string, unknown> }>
    > = {};
    for (const item of results) {
      collectionsData[item.col] = item.docs;
    }

    const now = new Date().toISOString();
    const { counts, totalDocuments, sha256 } = buildSnapshotEnvelope(
      collectionsData,
      authResult.user.email,
      now
    );

    const ref = db.collection("system_backups").doc();
    const manifest = {
      id: ref.id,
      createdAt: now,
      createdBy: authResult.user.email,
      type: "checkpoint_manifest",
      totalDocuments,
      counts,
      sha256,
    };
    await ref.set(manifest);

    return attachObservabilityHeaders(
      NextResponse.json({ ok: true, manifest }),
      startedAt,
      reqId
    );
  } catch (err) {
    return safeApiError(err, "Failed to verify or record backup.", {
      route: "/api/admin/backup:POST",
      req,
      actorUid: authResult.user.uid,
      requestId: reqId,
    });
  }
}
