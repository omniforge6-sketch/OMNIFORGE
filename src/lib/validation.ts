import { NextRequest, NextResponse } from "next/server";

/**
 * Shared validation and sanitization helpers for API routes and shared services.
 */

export async function parseJsonObject(
  req: NextRequest
): Promise<
  | { data: Record<string, unknown>; errorResponse?: undefined }
  | { data?: undefined; errorResponse: NextResponse }
> {
  try {
    const parsed: unknown = await req.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {
        errorResponse: NextResponse.json(
          { error: "Request body must be a JSON object." },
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

export function parseBoundedLimit(
  raw: string | null | undefined,
  defaultLimit: number,
  maxLimit = 100
): number {
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) {
    return defaultLimit;
  }
  return Math.min(Math.max(Math.trunc(num), 1), maxLimit);
}

export function isValidFirestoreId(id: string | null | undefined): boolean {
  if (!id || typeof id !== "string") return false;
  const trimmed = id.trim();
  if (!trimmed || trimmed === "." || trimmed === "..") return false;
  if (trimmed.includes("/") || trimmed.includes("\\")) return false;
  if (trimmed.length > 256) return false;
  return true;
}

export function isValidEmailAddress(email: string | null | undefined): boolean {
  if (!email || typeof email !== "string") return false;
  const trimmed = email.trim().toLowerCase();
  if (!trimmed || trimmed.length > 254) return false;
  if (trimmed.includes("/") || trimmed.includes("..") || trimmed.includes("\\")) {
    return false;
  }
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
}

export function sanitizeHttpUrl(
  raw: string | null | undefined,
  options: { allowRelative?: boolean } = {}
): string {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return "";

  if (options.allowRelative && trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    return trimmed;
  }

  const withScheme =
    /^https?:\/\//i.test(trimmed) || trimmed.includes("://") || /^[a-z]+:/i.test(trimmed)
      ? trimmed
      : `https://${trimmed}`;

  try {
    const parsed = new URL(withScheme);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return "";
    }
    if (!parsed.hostname || /\s/.test(parsed.hostname)) {
      return "";
    }
    return parsed.toString();
  } catch {
    return "";
  }
}

export function parseStrictOrder(raw: unknown, fallback = 10): number {
  if (raw === null || raw === undefined || raw === "" || typeof raw === "boolean") {
    return fallback;
  }
  if (Array.isArray(raw)) return fallback;
  const num = Number(raw);
  if (!Number.isFinite(num)) return fallback;
  return Math.trunc(num);
}

export function clampRating(raw: unknown, fallback = 5): number {
  if (raw === null || raw === undefined || raw === "" || typeof raw === "boolean") {
    return fallback;
  }
  const num = Number(raw);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(5, Math.max(1, Math.round(num)));
}

export function stripHeaderControlChars(value: string): string {
  return value.replace(/[\r\n"]+/g, " ").trim();
}
