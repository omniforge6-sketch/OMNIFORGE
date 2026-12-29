import { NextRequest, NextResponse } from "next/server";
import { getAdminDb, requireRole } from "@/lib/firebase/admin";
import { runCloudinaryOrphanCleanup } from "@/lib/cloudinary-cleanup";
import { buildBackpressureResponse } from "@/lib/rate-limit";
import {
  BackpressureOverloadError,
  withBackpressureLimit,
} from "@/lib/resilience";
import { timingSafeTokenEqual } from "@/lib/security-csrf";
import {
  attachObservabilityHeaders,
  getRequestId,
  safeApiError,
} from "@/lib/server-logger";

function cleanEnv(raw?: string): string {
  return (raw || "").trim().replace(/^["']|["']$/g, "");
}

function getConfiguredCronSecret(): string {
  const secret = cleanEnv(process.env.CRON_SECRET);
  return secret.length >= 16 ? secret : "";
}

function hasValidCronBearerHeader(req: NextRequest): boolean {
  const expectedSecret = getConfiguredCronSecret();
  if (!expectedSecret) return false;
  const authHeader = (req.headers.get("authorization") || "").trim();
  if (!authHeader.startsWith("Bearer ")) return false;
  const presented = authHeader.slice("Bearer ".length).trim();
  if (!presented) return false;
  return timingSafeTokenEqual(presented, expectedSecret);
}

function parseOptionalDryRunQuery(req: NextRequest): boolean | undefined {
  const raw = req.nextUrl.searchParams.get("dryRun");
  if (raw === null) return undefined;
  const clean = raw.trim().toLowerCase();
  if (clean === "1" || clean === "true" || clean === "yes") return true;
  if (clean === "0" || clean === "false" || clean === "no") return false;
  return undefined;
}

export async function GET(req: NextRequest) {
  const startedAt = Date.now();
  const reqId = getRequestId(req);

  if (!getConfiguredCronSecret()) {
    return attachObservabilityHeaders(
      NextResponse.json(
        { error: "CRON_SECRET is not configured on this environment." },
        { status: 503 }
      ),
      startedAt,
      reqId
    );
  }

  if (!hasValidCronBearerHeader(req)) {
    return attachObservabilityHeaders(
      NextResponse.json({ error: "Unauthorized cron invocation." }, { status: 401 }),
      startedAt,
      reqId
    );
  }

  const db = getAdminDb();
  if (!db) {
    return attachObservabilityHeaders(
      NextResponse.json({ error: "Database unavailable." }, { status: 503 }),
      startedAt,
      reqId
    );
  }

  try {
    const dryRun = parseOptionalDryRunQuery(req);
    const summary = await withBackpressureLimit("cron-cloudinary-cleanup", 1, () =>
      runCloudinaryOrphanCleanup({
        db,
        requestId: reqId,
        dryRun,
        actorUid: "vercel-cron",
      })
    );

    return attachObservabilityHeaders(
      NextResponse.json(summary, { status: summary.aborted ? 200 : summary.ok ? 200 : 207 }),
      startedAt,
      reqId
    );
  } catch (err) {
    if (err instanceof BackpressureOverloadError) {
      return attachObservabilityHeaders(buildBackpressureResponse(err), startedAt, reqId);
    }
    return safeApiError(err, "Cloudinary orphan cleanup failed.", {
      route: "/api/cron/cloudinary-cleanup:GET",
      req,
      requestId: reqId,
    });
  }
}

export async function POST(req: NextRequest) {
  const startedAt = Date.now();
  const reqId = getRequestId(req);

  let actorUid = "vercel-cron";
  if (!hasValidCronBearerHeader(req)) {
    const authResult = await requireRole(req, ["admin"]);
    if (authResult.errorResponse) return authResult.errorResponse;
    actorUid = authResult.user.uid;
  }

  const db = getAdminDb();
  if (!db) {
    return attachObservabilityHeaders(
      NextResponse.json({ error: "Database unavailable." }, { status: 503 }),
      startedAt,
      reqId
    );
  }

  try {
    let bodyDryRun = parseOptionalDryRunQuery(req);
    try {
      const text = await req.text();
      if (text.trim()) {
        const json = JSON.parse(text) as { dryRun?: unknown };
        if (typeof json.dryRun === "boolean") {
          bodyDryRun = json.dryRun;
        }
      }
    } catch {
      // Ignore empty or non-JSON body when query param/default suffices
    }

    const summary = await withBackpressureLimit("cron-cloudinary-cleanup", 1, () =>
      runCloudinaryOrphanCleanup({
        db,
        requestId: reqId,
        dryRun: bodyDryRun,
        actorUid,
      })
    );

    return attachObservabilityHeaders(
      NextResponse.json(summary, { status: summary.ok || summary.aborted ? 200 : 207 }),
      startedAt,
      reqId
    );
  } catch (err) {
    if (err instanceof BackpressureOverloadError) {
      return attachObservabilityHeaders(buildBackpressureResponse(err), startedAt, reqId);
    }
    return safeApiError(err, "Cloudinary orphan cleanup failed.", {
      route: "/api/cron/cloudinary-cleanup:POST",
      req,
      actorUid,
      requestId: reqId,
    });
  }
}
