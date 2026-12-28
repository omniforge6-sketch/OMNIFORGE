import { NextResponse, type NextRequest } from "next/server";
import { validateApiCsrfRequest } from "@/lib/security-csrf";

function isLocalHostname(hostname: string): boolean {
  const clean = hostname.split(":")[0]?.toLowerCase() || "";
  return clean === "localhost" || clean === "127.0.0.1" || clean === "[::1]";
}

export function proxy(request: NextRequest) {
  const host =
    request.headers.get("x-forwarded-host")?.split(",")[0]?.trim() ||
    request.headers.get("host") ||
    request.nextUrl.host;
  const forwardedProto = request.headers
    .get("x-forwarded-proto")
    ?.split(",")[0]
    ?.trim()
    .toLowerCase();

  // Enforce HTTPS redirect on non-local production traffic behind reverse proxies
  if (
    process.env.NODE_ENV === "production" &&
    forwardedProto === "http" &&
    host &&
    !isLocalHostname(host)
  ) {
    const httpsUrl = request.nextUrl.clone();
    httpsUrl.protocol = "https:";
    const [, explicitPort = ""] = host.split(":");
    httpsUrl.port = explicitPort;
    httpsUrl.host = host;
    return NextResponse.redirect(httpsUrl, 308);
  }

  // Enforce CSRF & cross-origin validation on unsafe `/api/*` requests
  if (request.nextUrl.pathname.startsWith("/api/")) {
    const csrfResult = validateApiCsrfRequest(request);
    if (!csrfResult.allowed) {
      return NextResponse.json(
        { error: csrfResult.reason || "Forbidden CSRF check." },
        { status: 403 }
      );
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.png|logo-mark.png).*)"],
};
