import { NextRequest, NextResponse } from "next/server";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import {
  attachObservabilityHeaders,
  getRequestId,
  logServerEvent,
  scrubSensitiveText,
} from "@/lib/server-logger";
import { parseJsonObject } from "@/lib/validation";

const VALID_SOURCES = new Set([
  "route_boundary",
  "global_boundary",
  "section_boundary",
  "window_error",
  "unhandled_rejection",
]);

export async function POST(req: NextRequest) {
  const startedAt = Date.now();
  const reqId = getRequestId(req);

  const rl = await checkRateLimit({
    bucket: "client-telemetry-error",
    identifier: getClientIp(req),
    limit: 20,
    windowMs: 5 * 60_000,
  });
  if (!rl.allowed) {
    return attachObservabilityHeaders(rl.response, startedAt, reqId);
  }

  const parsed = await parseJsonObject(req, 16 * 1024);
  if (parsed.errorResponse) {
    return attachObservabilityHeaders(parsed.errorResponse, startedAt, reqId);
  }
  const body = parsed.data;

  const rawSource = String(body.source || "route_boundary").trim();
  const source = VALID_SOURCES.has(rawSource) ? rawSource : "route_boundary";
  const name = scrubSensitiveText(String(body.name || "Error"), 80);
  const message = scrubSensitiveText(String(body.message || "Unexpected client error"), 300);
  const route = scrubSensitiveText(String(body.route || "/"), 120).split("?")[0];
  const digest = scrubSensitiveText(String(body.digest || ""), 64);

  logServerEvent("ERROR", "client_runtime_error", {
    requestId: reqId,
    source,
    name,
    message,
    route,
    ...(digest ? { digest } : {}),
  });

  const res = NextResponse.json({ ok: true, requestId: reqId }, { status: 202 });
  res.headers.set("Cache-Control", "no-store");
  return attachObservabilityHeaders(res, startedAt, reqId);
}
