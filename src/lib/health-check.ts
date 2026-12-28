import { NextRequest, NextResponse } from "next/server";
import { isCloudinaryConfigured } from "@/lib/cloudinary";
import {
  getAdminDb,
  isFirebaseAdminConfigured,
  verifyAuthFromRequest,
} from "@/lib/firebase/admin";
import { verifyMailerConnection } from "@/lib/mailer";
import {
  attachObservabilityHeaders,
  getAppReleaseInfo,
  getRequestId,
  logServerEvent,
} from "@/lib/server-logger";

const PROCESS_STARTED_AT = Date.now();
const globalShutdownState = globalThis as typeof globalThis & {
  __omniforgeShuttingDown?: boolean;
};

export function markServerShuttingDown() {
  globalShutdownState.__omniforgeShuttingDown = true;
}

export function isServerShuttingDown(): boolean {
  return Boolean(globalShutdownState.__omniforgeShuttingDown);
}

export function buildLivenessResponse(req: NextRequest, startedAt = Date.now()) {
  const reqId = getRequestId(req);
  const { release, environment } = getAppReleaseInfo();
  const res = NextResponse.json(
    {
      ok: true,
      status: "alive",
      release,
      environment,
      uptimeSeconds: Math.round((Date.now() - PROCESS_STARTED_AT) / 1000),
      timestamp: new Date().toISOString(),
    },
    { status: 200 }
  );
  res.headers.set("Cache-Control", "no-store");
  return attachObservabilityHeaders(res, startedAt, reqId);
}

async function pingFirestoreWithTimeout(timeoutMs = 3000): Promise<{
  ok: boolean;
  latencyMs: number;
}> {
  const db = getAdminDb();
  if (!db) {
    return { ok: false, latencyMs: 0 };
  }

  const started = Date.now();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const readPromise = db.collection("site_settings").doc("main").get();
    readPromise.catch(() => {});
    await Promise.race([
      readPromise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error("Firestore health timeout")),
          timeoutMs
        );
      }),
    ]);
    return { ok: true, latencyMs: Date.now() - started };
  } catch {
    return { ok: false, latencyMs: Date.now() - started };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function handleReadinessProbe(req: NextRequest) {
  const startedAt = Date.now();
  const reqId = getRequestId(req);
  const deepRequested = req.nextUrl.searchParams.get("deep") === "1";

  if (isServerShuttingDown()) {
    const res = NextResponse.json(
      {
        ok: false,
        status: "draining",
        timestamp: new Date().toISOString(),
        checks: { process: { ok: false } },
      },
      { status: 503 }
    );
    res.headers.set("Cache-Control", "no-store");
    return attachObservabilityHeaders(res, startedAt, reqId);
  }

  const adminConfigured = isFirebaseAdminConfigured();
  if (!adminConfigured) {
    const res = NextResponse.json(
      {
        ok: false,
        status: "degraded",
        timestamp: new Date().toISOString(),
        checks: {
          database: { ok: false },
        },
      },
      { status: 503 }
    );
    res.headers.set("Cache-Control", "no-store");
    return attachObservabilityHeaders(res, startedAt, reqId);
  }

  const dbPing = await pingFirestoreWithTimeout(3000);
  if (!dbPing.ok) {
    logServerEvent("ERROR", "health_check_database_failed", {
      requestId: reqId,
      latencyMs: dbPing.latencyMs,
    });
  }

  const baseChecks: Record<string, unknown> = {
    database: { ok: dbPing.ok, latencyMs: dbPing.latencyMs },
  };

  if (deepRequested) {
    const user = await verifyAuthFromRequest(req);
    if (!user || user.role !== "admin") {
      const res = NextResponse.json(
        { error: "Admin role required for deep health diagnostics." },
        { status: user ? 403 : 401 }
      );
      res.headers.set("Cache-Control", "no-store");
      return attachObservabilityHeaders(res, startedAt, reqId);
    }

    const [mailCheck, cloudinaryOk] = await Promise.all([
      verifyMailerConnection(),
      Promise.resolve(isCloudinaryConfigured()),
    ]);

    baseChecks.mailer = {
      ok: mailCheck.ok,
      optional: true,
      ...(mailCheck.ok
        ? {}
        : { warning: "SMTP verification failed or not configured." }),
    };
    baseChecks.cloudinary = {
      ok: cloudinaryOk,
      optional: true,
    };
  }

  const allHealthy = dbPing.ok;
  const res = NextResponse.json(
    {
      ok: allHealthy,
      status: allHealthy ? "healthy" : "degraded",
      timestamp: new Date().toISOString(),
      checks: baseChecks,
    },
    { status: allHealthy ? 200 : 503 }
  );
  res.headers.set("Cache-Control", "no-store");
  return attachObservabilityHeaders(res, startedAt, reqId);
}
