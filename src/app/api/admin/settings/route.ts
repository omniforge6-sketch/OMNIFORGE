import { NextRequest, NextResponse } from "next/server";
import { getAdminDb, normalizeEmail, requireRole } from "@/lib/firebase/admin";
import { DEFAULT_SITE_SETTINGS } from "@/lib/constants";
import { getSiteSettings } from "@/lib/firestore-data";
import type { ClientLogoItem, SiteSettings } from "@/types/domain";

export async function GET(req: NextRequest) {
  const authResult = await requireRole(req, ["admin"]);
  if (authResult.errorResponse) return authResult.errorResponse;

  const settings = await getSiteSettings();
  return NextResponse.json({ settings });
}

export async function PATCH(req: NextRequest) {
  const authResult = await requireRole(req, ["admin"]);
  if (authResult.errorResponse) return authResult.errorResponse;

  const db = getAdminDb();
  if (!db) {
    return NextResponse.json({ error: "Database unavailable." }, { status: 503 });
  }

  try {
    const current = await getSiteSettings();
    const body = await req.json();

    const nextSettings: SiteSettings = {
      ...DEFAULT_SITE_SETTINGS,
      ...current,
      brandName:
        typeof body?.brandName === "string" && body.brandName.trim()
          ? body.brandName.trim()
          : current.brandName,
      brandLogoUrl:
        typeof body?.brandLogoUrl === "string"
          ? body.brandLogoUrl.trim() || "/logo-mark.png"
          : current.brandLogoUrl || "/logo-mark.png",
      heroBadge:
        typeof body?.heroBadge === "string"
          ? body.heroBadge.trim()
          : current.heroBadge,
      heroHeadline:
        typeof body?.heroHeadline === "string" && body.heroHeadline.trim()
          ? body.heroHeadline.trim()
          : current.heroHeadline,
      heroSubheadline:
        typeof body?.heroSubheadline === "string"
          ? body.heroSubheadline.trim()
          : current.heroSubheadline,
      heroMediaUrl:
        typeof body?.heroMediaUrl === "string"
          ? body.heroMediaUrl.trim()
          : current.heroMediaUrl,
      heroMediaType:
        body?.heroMediaType === "video" || body?.heroMediaType === "image"
          ? body.heroMediaType
          : current.heroMediaType,
      requireFeedbackModeration:
        typeof body?.requireFeedbackModeration === "boolean"
          ? body.requireFeedbackModeration
          : current.requireFeedbackModeration,
      notificationEmails: Array.isArray(body?.notificationEmails)
        ? Array.from(
            new Set(
              body.notificationEmails
                .map((e: unknown) => normalizeEmail(String(e)))
                .filter((e: string) => e.includes("@"))
            )
          )
        : current.notificationEmails,
      clientLogos: Array.isArray(body?.clientLogos)
        ? body.clientLogos
            .filter(
              (l: unknown) =>
                Boolean(l && typeof l === "object" && (l as ClientLogoItem).name)
            )
            .map((l: ClientLogoItem, idx: number) => ({
              id: l.id || `logo-${Date.now()}-${idx}`,
              name: String(l.name).trim(),
              logoUrl: String(l.logoUrl || "").trim(),
              websiteUrl: l.websiteUrl ? String(l.websiteUrl).trim() : "",
            }))
        : current.clientLogos,
      updatedAt: new Date().toISOString(),
    };

    await db.collection("site_settings").doc("main").set(nextSettings, { merge: true });
    return NextResponse.json({ ok: true, settings: nextSettings });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to save settings.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
