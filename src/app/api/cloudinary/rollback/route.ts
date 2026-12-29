import { NextRequest, NextResponse } from "next/server";
import { requireRole } from "@/lib/firebase/admin";
import {
  deleteCloudinaryResourcesBatch,
  getCloudinaryResourceInfo,
  getCloudinaryRootFolder,
  isCloudinaryConfigured,
} from "@/lib/cloudinary";
import { isWithinAssetPrefix } from "@/lib/cloudinary-assets";
import { verifyMediaRollbackGrant } from "@/lib/private-media";
import { checkRateLimit } from "@/lib/rate-limit";
import {
  attachObservabilityHeaders,
  getRequestId,
  logServerEvent,
  safeApiError,
} from "@/lib/server-logger";
import { parseJsonObject } from "@/lib/validation";

const MAX_ROLLBACK_ASSETS = 30;
const ROLLBACK_MAX_AGE_MS = 60 * 60 * 1000;

interface RollbackCandidate {
  publicId?: unknown;
  resourceType?: unknown;
  deliveryType?: unknown;
  rollbackGrant?: {
    gu?: unknown;
    ge?: unknown;
    gs?: unknown;
  };
}

export async function POST(req: NextRequest) {
  const startedAt = Date.now();
  const reqId = getRequestId(req);

  const authResult = await requireRole(req, ["admin", "member", "client"]);
  if (authResult.errorResponse) return authResult.errorResponse;
  const { user } = authResult;

  const rl = await checkRateLimit({
    bucket: "cloudinary_rollback_user",
    identifier: user.uid,
    limit: 40,
    windowMs: 10 * 60 * 1000,
  });
  if (!rl.allowed) return attachObservabilityHeaders(rl.response, startedAt, reqId);

  if (!isCloudinaryConfigured()) {
    return attachObservabilityHeaders(
      NextResponse.json({ ok: true, deletedCount: 0, skipped: "unconfigured" }),
      startedAt,
      reqId
    );
  }

  const parsed = await parseJsonObject(req, 32 * 1024);
  if (parsed.errorResponse) return parsed.errorResponse;

  const rawAssets = Array.isArray(parsed.data.assets)
    ? (parsed.data.assets as RollbackCandidate[]).slice(0, MAX_ROLLBACK_ASSETS)
    : [];

  if (rawAssets.length === 0) {
    return attachObservabilityHeaders(
      NextResponse.json({ ok: true, deletedCount: 0 }),
      startedAt,
      reqId
    );
  }

  try {
    const rootFolder = getCloudinaryRootFolder();
    const grouped = new Map<
      string,
      {
        resourceType: "image" | "video" | "raw";
        deliveryType: "upload" | "authenticated";
        publicIds: string[];
      }
    >();
    let rejectedCount = 0;

    for (const item of rawAssets) {
      if (!item || typeof item !== "object") continue;
      const publicId = typeof item.publicId === "string" ? item.publicId.trim() : "";
      const resourceType: "image" | "video" | "raw" =
        item.resourceType === "video" || item.resourceType === "raw"
          ? item.resourceType
          : "image";
      const deliveryType: "upload" | "authenticated" =
        item.deliveryType === "authenticated" ? "authenticated" : "upload";

      if (!isWithinAssetPrefix(publicId, rootFolder)) {
        rejectedCount += 1;
        continue;
      }

      if (user.role === "client" && !publicId.startsWith(`${rootFolder}/messages/`)) {
        rejectedCount += 1;
        continue;
      }

      const grantOk =
        item.rollbackGrant &&
        verifyMediaRollbackGrant({
          uid: user.uid,
          publicId,
          gu: String(item.rollbackGrant.gu || ""),
          ge: Number(item.rollbackGrant.ge || 0),
          gs: String(item.rollbackGrant.gs || ""),
        });

      if (!grantOk) {
        rejectedCount += 1;
        continue;
      }

      // Guard against deleting older committed assets: rollback only deletes newly created uploads (< 60m).
      const info = await getCloudinaryResourceInfo({
        publicId,
        resourceType,
        deliveryType,
      });
      if (!info) {
        continue;
      }
      const createdMs = info.createdAt ? Date.parse(info.createdAt) : NaN;
      if (!Number.isFinite(createdMs) || Date.now() - createdMs > ROLLBACK_MAX_AGE_MS) {
        rejectedCount += 1;
        continue;
      }

      const bucketKey = `${resourceType}:${deliveryType}`;
      const existing = grouped.get(bucketKey);
      if (existing) {
        if (!existing.publicIds.includes(publicId)) {
          existing.publicIds.push(publicId);
        }
      } else {
        grouped.set(bucketKey, {
          resourceType,
          deliveryType,
          publicIds: [publicId],
        });
      }
    }

    let deletedCount = 0;
    const errors: string[] = [];
    for (const bucket of grouped.values()) {
      const res = await deleteCloudinaryResourcesBatch(bucket);
      deletedCount += res.deletedCount;
      errors.push(...res.errors);
    }

    logServerEvent("INFO", "cloudinary_rollback", {
      route: "/api/cloudinary/rollback",
      requestId: reqId,
      actorUid: user.uid,
      requested: rawAssets.length,
      deletedCount,
      rejectedCount,
      errorCount: errors.length,
    });

    return attachObservabilityHeaders(
      NextResponse.json({ ok: true, deletedCount, rejectedCount, errors }),
      startedAt,
      reqId
    );
  } catch (err) {
    return safeApiError(err, "Rollback cleanup failed.", {
      route: "/api/cloudinary/rollback",
      req,
      requestId: reqId,
      actorUid: user.uid,
    });
  }
}
