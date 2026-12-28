import crypto from "node:crypto";
import type { NextRequest } from "next/server";

export const CSRF_COOKIE_NAME = "omniforge_csrf";
export const CSRF_HEADER_NAME = "x-csrf-token";
const SESSION_COOKIE_NAME = "omniforge_session";

const UNSAFE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export function isUnsafeHttpMethod(method: string): boolean {
  return UNSAFE_METHODS.has(method.toUpperCase());
}

export function generateCsrfToken(): string {
  return crypto.randomBytes(24).toString("hex");
}

export function timingSafeTokenEqual(a: string, b: string): boolean {
  if (!a || !b) return false;
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function normalizeOriginString(raw?: string | null): string | null {
  const val = (raw || "").trim();
  if (!val || val === "null") return null;
  try {
    const u = new URL(val);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    return u.origin.toLowerCase();
  } catch {
    return null;
  }
}

export function getAllowedOriginsForRequest(req: NextRequest | Request): Set<string> {
  const allowed = new Set<string>();
  const headers = req.headers;

  const nextOrigin =
    "nextUrl" in req && req.nextUrl?.origin
      ? normalizeOriginString(req.nextUrl.origin)
      : null;
  if (nextOrigin) allowed.add(nextOrigin);

  const host = headers.get("x-forwarded-host")?.split(",")[0]?.trim() ||
    headers.get("host")?.split(",")[0]?.trim();
  const protoHeader = headers.get("x-forwarded-proto")?.split(",")[0]?.trim();

  if (host) {
    const hostname = host.split(":")[0]?.toLowerCase();
    const isLocal = hostname === "localhost" || hostname === "127.0.0.1";
    const inferredProto =
      protoHeader === "http" || protoHeader === "https"
        ? protoHeader
        : isLocal
          ? "http"
          : "https";
    const primaryOrigin = normalizeOriginString(`${inferredProto}://${host}`);
    if (primaryOrigin) allowed.add(primaryOrigin);
    if (isLocal) {
      const httpOrigin = normalizeOriginString(`http://${host}`);
      if (httpOrigin) allowed.add(httpOrigin);
    }
  }

  for (const envVal of [
    process.env.NEXT_PUBLIC_APP_URL,
    process.env.VERCEL_PROJECT_PRODUCTION_URL,
    process.env.VERCEL_URL,
  ]) {
    if (!envVal) continue;
    const clean = envVal.trim().replace(/^["']|["']$/g, "");
    const withScheme = /^https?:\/\//i.test(clean)
      ? clean
      : clean.startsWith("localhost") || clean.startsWith("127.0.0.1")
        ? `http://${clean}`
        : `https://${clean}`;
    const norm = normalizeOriginString(withScheme);
    if (norm) allowed.add(norm);
  }

  return allowed;
}

export interface CsrfValidationInput {
  method: string;
  originHeader: string | null;
  refererHeader: string | null;
  secFetchSite: string | null;
  csrfCookie: string | null;
  csrfHeader: string | null;
  hasSessionCookie: boolean;
  hasBearerAuth: boolean;
  allowedOrigins: Set<string>;
}

/**
 * Pure CSRF & cross-origin evaluation helper for unsafe `/api/*` requests.
 */
export function evaluateCsrfPolicy(input: CsrfValidationInput): {
  allowed: boolean;
  reason?: string;
} {
  if (!isUnsafeHttpMethod(input.method)) {
    return { allowed: true };
  }

  const fetchSite = (input.secFetchSite || "").trim().toLowerCase();
  if (fetchSite === "cross-site") {
    return { allowed: false, reason: "Cross-site state-changing request rejected." };
  }

  let verifiedSameOrigin = false;

  if (input.originHeader !== null && input.originHeader !== "") {
    const parsedOrigin = normalizeOriginString(input.originHeader);
    if (!parsedOrigin || !input.allowedOrigins.has(parsedOrigin)) {
      return { allowed: false, reason: "Untrusted request Origin rejected." };
    }
    verifiedSameOrigin = true;
  } else if (input.refererHeader) {
    const parsedReferer = normalizeOriginString(input.refererHeader);
    if (!parsedReferer || !input.allowedOrigins.has(parsedReferer)) {
      return { allowed: false, reason: "Untrusted request Referer rejected." };
    }
    verifiedSameOrigin = true;
  }

  const hasValidDoubleSubmit =
    Boolean(input.csrfCookie) &&
    Boolean(input.csrfHeader) &&
    timingSafeTokenEqual(input.csrfCookie || "", input.csrfHeader || "");

  // When a mutation carries an HTTP-only session cookie without Authorization: Bearer,
  // require verified same-origin headers OR a valid double-submit CSRF token.
  if (input.hasSessionCookie && !input.hasBearerAuth) {
    if (!verifiedSameOrigin && !hasValidDoubleSubmit) {
      return {
        allowed: false,
        reason: "Missing CSRF verification for cookie-authenticated request.",
      };
    }
    if (input.csrfCookie && input.csrfHeader && !hasValidDoubleSubmit) {
      return {
        allowed: false,
        reason: "Invalid CSRF token.",
      };
    }
  }

  return { allowed: true };
}

export function validateApiCsrfRequest(req: NextRequest): {
  allowed: boolean;
  reason?: string;
} {
  const authHeader = req.headers.get("authorization") || "";
  const hasBearerAuth = authHeader.startsWith("Bearer ") && authHeader.length > 10;
  const hasSessionCookie = Boolean(req.cookies.get(SESSION_COOKIE_NAME)?.value);

  return evaluateCsrfPolicy({
    method: req.method,
    originHeader: req.headers.get("origin"),
    refererHeader: req.headers.get("referer"),
    secFetchSite: req.headers.get("sec-fetch-site"),
    csrfCookie: req.cookies.get(CSRF_COOKIE_NAME)?.value || null,
    csrfHeader: req.headers.get(CSRF_HEADER_NAME),
    hasSessionCookie,
    hasBearerAuth,
    allowedOrigins: getAllowedOriginsForRequest(req),
  });
}
