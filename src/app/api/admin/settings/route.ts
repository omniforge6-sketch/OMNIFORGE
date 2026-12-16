import { NextRequest, NextResponse } from "next/server";
import { getAdminDb, normalizeEmail, requireRole } from "@/lib/firebase/admin";
import { DEFAULT_SITE_SETTINGS, DEFAULT_SOCIAL_LINKS } from "@/lib/constants";
import {
  getSiteSettingsOrThrow,
  invalidateShowcaseCache,
} from "@/lib/firestore-data";
import {
  isValidEmailAddress,
  parseJsonObject,
  sanitizeHttpUrl,
} from "@/lib/validation";
import type {
  ClientLogoItem,
  SiteSettings,
  SocialLinkItem,
  SocialPlatform,
} from "@/types/domain";

const VALID_PLATFORMS = new Set<SocialPlatform>([
  "instagram",
  "youtube",
  "twitter",
  "facebook",
  "linkedin",
  "whatsapp",
  "telegram",
  "github",
  "discord",
  "website",
  "custom",
]);

export async function GET(req: NextRequest) {
  const authResult = await requireRole(req, ["admin"]);
  if (authResult.errorResponse) return authResult.errorResponse;

  try {
    const settings = await getSiteSettingsOrThrow();
    return NextResponse.json({ settings });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to load site settings.";
    return NextResponse.json({ error: message }, { status: 503 });
  }
}

export async function PATCH(req: NextRequest) {
  const authResult = await requireRole(req, ["admin"]);
  if (authResult.errorResponse) return authResult.errorResponse;

  const db = getAdminDb();
  if (!db) {
    return NextResponse.json({ error: "Database unavailable." }, { status: 503 });
  }

  const parsed = await parseJsonObject(req);
  if (parsed.errorResponse) return parsed.errorResponse;
  const body = parsed.data;

  try {
    const current = await getSiteSettingsOrThrow();

    if (typeof body.brandName === "string" && !body.brandName.trim()) {
      return NextResponse.json(
        { error: "Brand name cannot be empty." },
        { status: 400 }
      );
    }
    if (typeof body.heroHeadline === "string" && !body.heroHeadline.trim()) {
      return NextResponse.json(
        { error: "Hero headline cannot be empty." },
        { status: 400 }
      );
    }

    let nextSocialLinks = current.socialLinks || DEFAULT_SOCIAL_LINKS;
    if (Array.isArray(body.socialLinks)) {
      const sanitizedList: SocialLinkItem[] = [];
      for (let idx = 0; idx < body.socialLinks.length; idx++) {
        const rawItem = body.socialLinks[idx];
        if (!rawItem || typeof rawItem !== "object") continue;
        const s = rawItem as SocialLinkItem;
        if (!String(s.url || "").trim()) continue;

        const cleanUrl = sanitizeHttpUrl(String(s.url || ""));
        if (!cleanUrl) {
          return NextResponse.json(
            {
              error: `Invalid URL for social channel "${String(s.label || s.platform || idx + 1)}". Use a valid https:// URL.`,
            },
            { status: 400 }
          );
        }

        const platformRaw = String(s.platform || "website") as SocialPlatform;
        const platform: SocialPlatform = VALID_PLATFORMS.has(platformRaw)
          ? platformRaw
          : "website";
        const customIconUrl = sanitizeHttpUrl(
          typeof s.customIconUrl === "string" ? s.customIconUrl : "",
          { allowRelative: true }
        );
        sanitizedList.push({
          id: s.id || `social-${Date.now()}-${idx}`,
          platform,
          label: String(s.label || platform).trim(),
          url: cleanUrl,
          ...(customIconUrl ? { customIconUrl } : {}),
          active: s.active !== false,
          isPlaceholder: Boolean(s.isPlaceholder),
        });
      }
      nextSocialLinks = sanitizedList;
    }

    const nextSettings: SiteSettings = {
      ...DEFAULT_SITE_SETTINGS,
      ...current,
      brandName:
        typeof body.brandName === "string"
          ? body.brandName.trim()
          : current.brandName,
      brandLogoUrl:
        typeof body.brandLogoUrl === "string"
          ? sanitizeHttpUrl(body.brandLogoUrl, { allowRelative: true }) ||
            "/logo-mark.png"
          : current.brandLogoUrl || "/logo-mark.png",
      heroBadge:
        typeof body.heroBadge === "string"
          ? body.heroBadge.trim()
          : current.heroBadge,
      heroHeadline:
        typeof body.heroHeadline === "string"
          ? body.heroHeadline.trim()
          : current.heroHeadline,
      heroSubheadline:
        typeof body.heroSubheadline === "string"
          ? body.heroSubheadline.trim()
          : current.heroSubheadline,
      heroMediaUrl:
        typeof body.heroMediaUrl === "string"
          ? sanitizeHttpUrl(body.heroMediaUrl, { allowRelative: true })
          : current.heroMediaUrl,
      heroMediaType:
        body.heroMediaType === "video" || body.heroMediaType === "image"
          ? body.heroMediaType
          : current.heroMediaType,
      requireFeedbackModeration:
        typeof body.requireFeedbackModeration === "boolean"
          ? body.requireFeedbackModeration
          : current.requireFeedbackModeration,
      notificationEmails: Array.isArray(body.notificationEmails)
        ? Array.from(
            new Set(
              body.notificationEmails
                .map((e: unknown) => normalizeEmail(String(e)))
                .filter((e: string) => isValidEmailAddress(e))
            )
          )
        : current.notificationEmails,
      clientLogos: Array.isArray(body.clientLogos)
        ? body.clientLogos
            .filter(
              (l: unknown): l is ClientLogoItem =>
                Boolean(
                  l &&
                    typeof l === "object" &&
                    typeof (l as ClientLogoItem).name === "string" &&
                    (l as ClientLogoItem).name.trim().length > 0
                )
            )
            .map((l: ClientLogoItem, idx: number) => ({
              id: l.id || `logo-${Date.now()}-${idx}`,
              name: l.name.trim(),
              logoUrl: sanitizeHttpUrl(l.logoUrl, { allowRelative: true }),
              websiteUrl: l.websiteUrl ? sanitizeHttpUrl(l.websiteUrl) : "",
            }))
        : current.clientLogos,
      socialSectionTitle:
        typeof body.socialSectionTitle === "string"
          ? body.socialSectionTitle.trim()
          : current.socialSectionTitle || "",
      socialLinks: nextSocialLinks,
      updatedAt: new Date().toISOString(),
    };

    await db.collection("site_settings").doc("main").set(nextSettings, { merge: true });
    invalidateShowcaseCache();
    return NextResponse.json({ ok: true, settings: nextSettings });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to save settings.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
