import { FieldPath, type Firestore } from "firebase-admin/firestore";
import {
  deleteCloudinaryResourcesBatch,
  getCloudinaryRootFolder,
  isCloudinaryConfigured,
  listCloudinaryResourcesPage,
} from "@/lib/cloudinary";
import {
  collectActivePublicIdsFromRecord,
  partitionOrphanCandidates,
  type CloudinaryInventoryItem,
} from "@/lib/cloudinary-assets";
import { logServerEvent } from "@/lib/server-logger";

const MEDIA_BEARING_COLLECTIONS = [
  "site_settings",
  "services",
  "products",
  "projects",
  "team_members",
  "deliverables",
  "project_messages",
  "leads",
  "users",
] as const;

const RESOURCE_TARGETS: Array<{
  resourceType: "image" | "video" | "raw";
  deliveryType: "upload" | "authenticated";
}> = [
  { resourceType: "image", deliveryType: "upload" },
  { resourceType: "video", deliveryType: "upload" },
  { resourceType: "raw", deliveryType: "upload" },
  { resourceType: "image", deliveryType: "authenticated" },
  { resourceType: "video", deliveryType: "authenticated" },
  { resourceType: "raw", deliveryType: "authenticated" },
];

export interface OrphanCleanupSummary {
  ok: boolean;
  aborted: boolean;
  abortReason?: string;
  dryRun: boolean;
  rootPrefix: string;
  graceHours: number;
  scannedCollections: number;
  scannedDocs: number;
  activePublicIdsCount: number;
  cloudinaryScanned: number;
  protectedByActive: number;
  protectedByGrace: number;
  skippedOutsidePrefix: number;
  orphanCount: number;
  deletedCount: number;
  sampleOrphanIds: string[];
  errors: string[];
  durationMs: number;
}

function cleanEnv(raw?: string): string {
  return (raw || "").trim().replace(/^["']|["']$/g, "");
}

export function resolveCleanupGraceHours(): number {
  const parsed = Number(cleanEnv(process.env.CLOUDINARY_CLEANUP_GRACE_HOURS));
  if (!Number.isFinite(parsed) || parsed <= 0) return 36;
  return Math.max(24, Math.min(168, Math.trunc(parsed)));
}

export function isCleanupDryRunEnabled(explicitDryRun?: boolean): boolean {
  if (typeof explicitDryRun === "boolean") return explicitDryRun;
  const envVal = cleanEnv(process.env.CLOUDINARY_CLEANUP_DRY_RUN).toLowerCase();
  return envVal === "true" || envVal === "1" || envVal === "yes";
}

async function scanCollectionPublicIds(
  db: Firestore,
  collectionName: (typeof MEDIA_BEARING_COLLECTIONS)[number],
  activePublicIds: Set<string>
): Promise<number> {
  let scanned = 0;
  let lastDoc: FirebaseFirestore.QueryDocumentSnapshot | null = null;
  const maxPages = 40;

  for (let page = 0; page < maxPages; page += 1) {
    let q = db
      .collection(collectionName)
      .orderBy(FieldPath.documentId())
      .limit(500);
    if (lastDoc) {
      q = q.startAfter(lastDoc);
    }
    const snap = await q.get();
    if (snap.empty) break;

    for (const docSnap of snap.docs) {
      scanned += 1;
      collectActivePublicIdsFromRecord(docSnap.data(), activePublicIds);
    }

    lastDoc = snap.docs[snap.docs.length - 1];
    if (snap.docs.length < 500) break;
  }

  return scanned;
}

export async function runCloudinaryOrphanCleanup(params: {
  db: Firestore;
  requestId?: string;
  dryRun?: boolean;
  actorUid?: string;
}): Promise<OrphanCleanupSummary> {
  const startedAt = Date.now();
  const rootPrefix = getCloudinaryRootFolder();
  const graceHours = resolveCleanupGraceHours();
  const dryRun = isCleanupDryRunEnabled(params.dryRun);

  const baseSummary: Omit<OrphanCleanupSummary, "ok" | "aborted" | "durationMs"> = {
    dryRun,
    rootPrefix,
    graceHours,
    scannedCollections: 0,
    scannedDocs: 0,
    activePublicIdsCount: 0,
    cloudinaryScanned: 0,
    protectedByActive: 0,
    protectedByGrace: 0,
    skippedOutsidePrefix: 0,
    orphanCount: 0,
    deletedCount: 0,
    sampleOrphanIds: [],
    errors: [],
  };

  if (!isCloudinaryConfigured()) {
    return {
      ...baseSummary,
      ok: false,
      aborted: true,
      abortReason: "cloudinary_not_configured",
      durationMs: Date.now() - startedAt,
    };
  }

  // Step 1: Collect every referenced public_id across all Firestore collections.
  // Fail closed: if ANY collection read fails, abort before touching Cloudinary.
  const activePublicIds = new Set<string>();
  let scannedDocs = 0;

  try {
    for (const col of MEDIA_BEARING_COLLECTIONS) {
      const count = await scanCollectionPublicIds(params.db, col, activePublicIds);
      scannedDocs += count;
      baseSummary.scannedCollections += 1;
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Database read error.";
    logServerEvent("ERROR", "cloudinary_cleanup_aborted_db_error", {
      route: "/api/cron/cloudinary-cleanup",
      requestId: params.requestId,
      actorUid: params.actorUid,
      error: msg,
    });
    return {
      ...baseSummary,
      scannedDocs,
      activePublicIdsCount: activePublicIds.size,
      ok: false,
      aborted: true,
      abortReason: "database_read_failed",
      errors: [msg],
      durationMs: Date.now() - startedAt,
    };
  }

  // Safeguard: never delete Cloudinary assets if DB appears empty (0 docs or 0 tracked refs).
  if (scannedDocs === 0 || activePublicIds.size === 0) {
    logServerEvent("WARN", "cloudinary_cleanup_aborted_empty_db", {
      route: "/api/cron/cloudinary-cleanup",
      requestId: params.requestId,
      actorUid: params.actorUid,
      scannedDocs,
      activePublicIdsCount: activePublicIds.size,
    });
    return {
      ...baseSummary,
      scannedDocs,
      activePublicIdsCount: activePublicIds.size,
      ok: false,
      aborted: true,
      abortReason: "empty_database_safeguard",
      durationMs: Date.now() - startedAt,
    };
  }

  // Step 2: Paginate Cloudinary Admin API under the app's root folder prefix.
  const inventory: CloudinaryInventoryItem[] = [];
  const listingErrors: string[] = [];

  for (const target of RESOURCE_TARGETS) {
    let nextCursor: string | undefined;
    for (let page = 0; page < 40; page += 1) {
      try {
        const res = await listCloudinaryResourcesPage({
          prefix: `${rootPrefix}/`,
          resourceType: target.resourceType,
          deliveryType: target.deliveryType,
          nextCursor,
          maxResults: 500,
        });
        inventory.push(...res.resources);
        if (!res.nextCursor) break;
        nextCursor = res.nextCursor;
      } catch (err) {
        listingErrors.push(
          `${target.resourceType}/${target.deliveryType}: ${
            err instanceof Error ? err.message : "Listing failed"
          }`
        );
        break;
      }
    }
  }

  if (listingErrors.length > 0 && inventory.length === 0) {
    return {
      ...baseSummary,
      scannedDocs,
      activePublicIdsCount: activePublicIds.size,
      ok: false,
      aborted: true,
      abortReason: "cloudinary_listing_failed",
      errors: listingErrors,
      durationMs: Date.now() - startedAt,
    };
  }

  // Step 3: Diff against DB Set & apply 24–48h+ grace window safeguard.
  const diff = partitionOrphanCandidates({
    inventory,
    activePublicIds,
    rootPrefix,
    graceHours,
  });

  // Step 4: Delete orphaned assets in batches of 100 (unless DRY_RUN is active).
  let deletedCount = 0;
  const deleteErrors: string[] = [...listingErrors];

  if (!dryRun && diff.orphans.length > 0) {
    const grouped = new Map<
      string,
      {
        resourceType: "image" | "video" | "raw";
        deliveryType: "upload" | "authenticated";
        publicIds: string[];
      }
    >();

    for (const orphan of diff.orphans) {
      const key = `${orphan.resourceType}:${orphan.deliveryType}`;
      const existing = grouped.get(key);
      if (existing) {
        existing.publicIds.push(orphan.publicId);
      } else {
        grouped.set(key, {
          resourceType: orphan.resourceType,
          deliveryType: orphan.deliveryType,
          publicIds: [orphan.publicId],
        });
      }
    }

    for (const bucket of grouped.values()) {
      const batchResult = await deleteCloudinaryResourcesBatch(bucket);
      deletedCount += batchResult.deletedCount;
      deleteErrors.push(...batchResult.errors);
    }
  }

  const summary: OrphanCleanupSummary = {
    ok: deleteErrors.length === 0,
    aborted: false,
    dryRun,
    rootPrefix,
    graceHours,
    scannedCollections: baseSummary.scannedCollections,
    scannedDocs,
    activePublicIdsCount: activePublicIds.size,
    cloudinaryScanned: inventory.length,
    protectedByActive: diff.protectedByActive,
    protectedByGrace: diff.protectedByGrace,
    skippedOutsidePrefix: diff.skippedOutsidePrefix,
    orphanCount: diff.orphans.length,
    deletedCount,
    sampleOrphanIds: diff.orphans.slice(0, 25).map((o) => o.publicId),
    errors: deleteErrors,
    durationMs: Date.now() - startedAt,
  };

  logServerEvent(
    deleteErrors.length > 0 ? "WARN" : "INFO",
    "cloudinary_orphan_cleanup_summary",
    {
      route: "/api/cron/cloudinary-cleanup",
      requestId: params.requestId,
      actorUid: params.actorUid,
      dryRun: summary.dryRun,
      rootPrefix: summary.rootPrefix,
      graceHours: summary.graceHours,
      scannedDocs: summary.scannedDocs,
      activePublicIdsCount: summary.activePublicIdsCount,
      cloudinaryScanned: summary.cloudinaryScanned,
      protectedByActive: summary.protectedByActive,
      protectedByGrace: summary.protectedByGrace,
      orphanCount: summary.orphanCount,
      deletedCount: summary.deletedCount,
      errorCount: summary.errors.length,
      durationMs: summary.durationMs,
    }
  );

  // Record latest cleanup summary under system_config (non-blocking audit trail).
  try {
    await params.db.collection("system_config").doc("cloudinary_cleanup_last_run").set({
      ...summary,
      sampleOrphanIds: summary.sampleOrphanIds.slice(0, 10),
      ranAt: new Date().toISOString(),
    });
  } catch {
    // Non-critical audit write failure should not override sweep result
  }

  return summary;
}
