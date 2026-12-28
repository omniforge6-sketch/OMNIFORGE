import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getPublicShowcaseData } from "@/lib/firestore-data";
import {
  attachObservabilityHeaders,
  getRequestId,
  safeApiError,
} from "@/lib/server-logger";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const startedAt = Date.now();
  const reqId = getRequestId(req);
  try {
    const data = await getPublicShowcaseData();
    const jsonBody = JSON.stringify(data);
    const etag = `"${crypto.createHash("sha256").update(jsonBody).digest("base64url").slice(0, 24)}"`;
    const cacheHeader = "public, max-age=15, stale-while-revalidate=45";

    const ifNoneMatch = (req.headers.get("if-none-match") || "").trim();
    if (
      ifNoneMatch &&
      ifNoneMatch
        .split(",")
        .map((tag) => tag.trim())
        .some((tag) => tag === etag || tag === `W/${etag}` || tag === "*")
    ) {
      const notModified = new NextResponse(null, { status: 304 });
      notModified.headers.set("ETag", etag);
      notModified.headers.set("Cache-Control", cacheHeader);
      notModified.headers.set("Vary", "Accept-Encoding");
      return attachObservabilityHeaders(notModified, startedAt, reqId);
    }

    const res = new NextResponse(jsonBody, {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        ETag: etag,
        "Cache-Control": cacheHeader,
        Vary: "Accept-Encoding",
      },
    });
    return attachObservabilityHeaders(res, startedAt, reqId);
  } catch (err) {
    return safeApiError(err, "Failed to load showcase.", {
      route: "/api/public/showcase:GET",
      req,
      requestId: reqId,
    });
  }
}
