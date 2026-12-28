import { NextRequest, NextResponse } from "next/server";

export * from "./validation-core";

const MAX_JSON_BODY_BYTES = 256 * 1024;

export async function parseJsonObject(
  req: NextRequest,
  maxBytes = MAX_JSON_BODY_BYTES
): Promise<
  | { data: Record<string, unknown>; errorResponse?: undefined }
  | { data?: undefined; errorResponse: NextResponse }
> {
  try {
    const contentType = (req.headers.get("content-type") || "").toLowerCase();
    if (contentType && !contentType.includes("application/json")) {
      return {
        errorResponse: NextResponse.json(
          { error: "Content-Type must be application/json." },
          { status: 415 }
        ),
      };
    }

    const rawText = await req.text();
    if (Buffer.byteLength(rawText, "utf8") > maxBytes) {
      return {
        errorResponse: NextResponse.json(
          { error: "Request body exceeds allowed size limit." },
          { status: 413 }
        ),
      };
    }

    if (!rawText.trim()) {
      return { data: {} };
    }

    const parsed = JSON.parse(rawText) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {
        errorResponse: NextResponse.json(
          { error: "Request body must be a valid JSON object." },
          { status: 400 }
        ),
      };
    }

    return { data: parsed as Record<string, unknown> };
  } catch {
    return {
      errorResponse: NextResponse.json(
        { error: "Invalid JSON payload." },
        { status: 400 }
      ),
    };
  }
}
