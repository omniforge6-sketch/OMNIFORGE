import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { scrubSensitiveText } from "@/lib/validation-core";

export { scrubSensitiveText };
export type LogLevel = "DEBUG" | "INFO" | "WARN" | "ERROR";

const SENSITIVE_KEY_PATTERN =
  /password|secret|token|apiKey|api_key|authorization|cookie|otp|private_key|privateKey/i;

export function getAppReleaseInfo() {
  const release = (
    process.env.VERCEL_GIT_COMMIT_SHA ||
    process.env.NEXT_PUBLIC_APP_VERSION ||
    "local"
  )
    .trim()
    .slice(0, 12);
  const environment = (
    process.env.VERCEL_ENV ||
    process.env.NODE_ENV ||
    "development"
  ).trim();
  return { release, environment };
}

function sanitizeMetadata(value: unknown, depth = 0): unknown {
  if (depth > 4) return "[max-depth]";
  if (value === null || value === undefined) return value;
  if (typeof value === "string") {
    return scrubSensitiveText(value, 500);
  }
  if (typeof value === "number" || typeof value === "boolean") {
    return value;
  }
  if (value instanceof Error) {
    return {
      name: value.name,
      message: scrubSensitiveText(value.message, 300),
    };
  }
  if (Array.isArray(value)) {
    return value.slice(0, 20).map((item) => sanitizeMetadata(item, depth + 1));
  }
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_PATTERN.test(k)) {
        out[k] = "[REDACTED]";
      } else {
        out[k] = sanitizeMetadata(v, depth + 1);
      }
    }
    return out;
  }
  return String(value);
}

export function getRequestId(req?: NextRequest | Request): string {
  const incoming =
    req?.headers?.get("x-request-id")?.trim() ||
    req?.headers?.get("x-vercel-id")?.trim();
  if (incoming && /^[A-Za-z0-9_.:-]{4,80}$/.test(incoming)) {
    return incoming;
  }
  return crypto.randomUUID();
}

function forwardErrorTelemetryWebhook(entry: Record<string, unknown>) {
  const hookUrl = (process.env.ERROR_TRACKING_WEBHOOK_URL || "").trim();
  if (!hookUrl || !hookUrl.startsWith("https://")) return;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2000);
  fetch(hookUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(entry),
    signal: controller.signal,
  })
    .catch(() => {})
    .finally(() => clearTimeout(timer));
}

export function logServerEvent(
  level: LogLevel,
  event: string,
  meta: Record<string, unknown> = {}
): void {
  const shouldEmitDebug = process.env.LOG_LEVEL === "DEBUG";
  if (level === "DEBUG" && !shouldEmitDebug) return;

  const { release, environment } = getAppReleaseInfo();
  const entry = {
    ts: new Date().toISOString(),
    level,
    event,
    release,
    env: environment,
    ...(sanitizeMetadata(meta) as Record<string, unknown>),
  };
  const line = JSON.stringify(entry);

  if (level === "ERROR") {
    console.error(line);
    forwardErrorTelemetryWebhook(entry);
  } else if (level === "WARN") {
    console.warn(line);
  } else {
    console.info(line);
  }
}

export function safeApiError(
  err: unknown,
  fallbackMessage: string,
  options: {
    route: string;
    req?: NextRequest | Request;
    status?: number;
    actorUid?: string;
    requestId?: string;
  }
): NextResponse {
  const requestId = options.requestId || getRequestId(options.req);
  const status = options.status ?? 500;
  logServerEvent("ERROR", "api_error", {
    requestId,
    route: options.route,
    status,
    actorUid: options.actorUid,
    error: err instanceof Error ? err : String(err),
  });

  const res = NextResponse.json(
    {
      error: fallbackMessage,
      requestId,
    },
    { status }
  );
  res.headers.set("X-Request-Id", requestId);
  return res;
}

export function attachObservabilityHeaders(
  res: NextResponse,
  startedAtMs: number,
  requestId: string
): NextResponse {
  const durationMs = Math.max(0, Date.now() - startedAtMs);
  res.headers.set("X-Request-Id", requestId);
  res.headers.set("X-Response-Time", `${durationMs}ms`);
  return res;
}
