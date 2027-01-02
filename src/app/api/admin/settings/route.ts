import { NextRequest, NextResponse } from "next/server";
import { getAdminDb, normalizeEmail, requireRole } from "@/lib/firebase/admin";
import { DEFAULT_SITE_SETTINGS, DEFAULT_SOCIAL_LINKS } from "@/lib/constants";
import {
  DEFAULT_FEATURE_FLAGS,
  resolveFeatureFlags,
} from "@/lib/feature-flags";
import { resolveStoredPublicId } from "@/lib/cloudinary-assets";
import {
  DEFAULT_PAYMENT_SETTINGS,
  isValidUpiId,
  sanitizePaymentSettings,
} from "@/lib/payment";
import {
  getSiteSettingsOrThrow,
  invalidateShowcaseCache,
} from "@/lib/firestore-data";
import {
  attachObservabilityHeaders,
  getRequestId,
  safeApiError,
} from "@/lib/server-logger";
import {
  clampString,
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
  const startedAt = Date.now();
  const reqId = getRequestId(req);
  const authResult = await requireRole(req, ["admin"]);
  if (authResult.errorResponse) return authResult.errorResponse;

  try {
    const settings = await getSiteSettingsOrThrow();
    return attachObservabilityHeaders(
      NextResponse.json({ settings }),
      startedAt,
      reqId
    );
  } catch (err) {
    return safeApiError(err, "Failed to load site settings.", {
      route: "/api/admin/settings:GET",
      req,
      status: 503,
      actorUid: authResult.user.uid,
      requestId: reqId,
    });
  }
}

export async function PATCH(req: NextRequest) {
  const startedAt = Date.now();
  const reqId = getRequestId(req);
  const authResult = await requireRole(req, ["admin"]);
  if (authResult.errorResponse) return authResult.errorResponse;

  const db = getAdminDb();
  if (!db) {
    return attachObservabilityHeaders(
      NextResponse.json({ error: "Database unavailable." }, { status: 503 }),
      startedAt,
      reqId
    );
  }

  const parsed = await parseJsonObject(req);
  if (parsed.errorResponse) return parsed.errorResponse;
  const body = parsed.data;

  try {
    const current = await getSiteSettingsOrThrow();

    if (typeof body.brandName === "string" && !body.brandName.trim()) {
      return attachObservabilityHeaders(
        NextResponse.json(
          { error: "Brand name cannot be empty." },
          { status: 400 }
        ),
        startedAt,
        reqId
      );
    }
    if (typeof body.heroHeadline === "string" && !body.heroHeadline.trim()) {
      return attachObservabilityHeaders(
        NextResponse.json(
          { error: "Hero headline cannot be empty." },
          { status: 400 }
        ),
        startedAt,
        reqId
      );
    }

    let nextSocialLinks = current.socialLinks || DEFAULT_SOCIAL_LINKS;
    if (Array.isArray(body.socialLinks)) {
      const sanitizedList: SocialLinkItem[] = [];
      for (let idx = 0; idx < Math.min(body.socialLinks.length, 30); idx++) {
        const rawItem = body.socialLinks[idx];
        if (!rawItem || typeof rawItem !== "object") continue;
        const s = rawItem as SocialLinkItem;
        if (!String(s.url || "").trim()) continue;

        const cleanUrl = sanitizeHttpUrl(String(s.url || ""));
        if (!cleanUrl) {
          return attachObservabilityHeaders(
            NextResponse.json(
              {
                error: `Invalid URL for social channel "${clampString(s.label || s.platform || idx + 1, 40)}". Use a valid https:// URL.`,
              },
              { status: 400 }
            ),
            startedAt,
            reqId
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
        const customIconPublicId = resolveStoredPublicId(
          s.customIconPublicId,
          customIconUrl
        );
        sanitizedList.push({
          id: clampString(s.id, 64) || `social-${Date.now()}-${idx}`,
          platform,
          label: clampString(s.label || platform, 60),
          url: cleanUrl,
          ...(customIconUrl ? { customIconUrl } : {}),
          ...(customIconPublicId ? { customIconPublicId } : {}),
          active: s.active !== false,
          isPlaceholder: Boolean(s.isPlaceholder),
        });
      }
      nextSocialLinks = sanitizedList;
    }

    let nextPayment = sanitizePaymentSettings(current.payment || DEFAULT_PAYMENT_SETTINGS);
    if (body.payment && typeof body.payment === "object") {
      const rawPay = body.payment as Record<string, unknown>;
      const rawUpiId =
        rawPay.upiId !== undefined ? String(rawPay.upiId || "").trim() : nextPayment.upiId;
      if (rawUpiId && !isValidUpiId(rawUpiId)) {
        return attachObservabilityHeaders(
          NextResponse.json(
            {
              error: "Enter a valid UPI ID (for example, yourname@okaxis or omniforge@ybl).",
            },
            { status: 400 }
          ),
          startedAt,
          reqId
        );
      }
      const nextQrUrl =
        rawPay.upiQrUrl !== undefined
          ? sanitizeHttpUrl(String(rawPay.upiQrUrl || ""), { allowRelative: false })
          : nextPayment.upiQrUrl || "";
      if (
        rawPay.upiQrUrl !== undefined &&
        String(rawPay.upiQrUrl || "").trim() &&
        !nextQrUrl
      ) {
        return attachObservabilityHeaders(
          NextResponse.json(
            { error: "Invalid UPI QR image URL. Use a valid https:// image URL." },
            { status: 400 }
          ),
          startedAt,
          reqId
        );
      }
      const nextQrPublicId =
        rawPay.upiQrUrl !== undefined
          ? resolveStoredPublicId(rawPay.upiQrPublicId, nextQrUrl) || ""
          : nextPayment.upiQrPublicId || "";
      const rawShipping =
        rawPay.shippingChargeInr !== undefined
          ? Number(rawPay.shippingChargeInr)
          : nextPayment.shippingChargeInr;
      if (!Number.isFinite(rawShipping) || rawShipping < 0 || rawShipping > 100_000) {
        return attachObservabilityHeaders(
          NextResponse.json(
            { error: "Shipping charge must be between ₹0 and ₹1,00,000." },
            { status: 400 }
          ),
          startedAt,
          reqId
        );
      }
      nextPayment = sanitizePaymentSettings({
        upiEnabled:
          typeof rawPay.upiEnabled === "boolean"
            ? rawPay.upiEnabled
            : nextPayment.upiEnabled,
        upiId: rawUpiId,
        upiPayeeName:
          typeof rawPay.upiPayeeName === "string"
            ? rawPay.upiPayeeName
            : nextPayment.upiPayeeName,
        shippingChargeInr: Math.round(rawShipping),
        upiQrUrl: nextQrUrl,
        ...(nextQrPublicId ? { upiQrPublicId: nextQrPublicId } : {}),
        instructions:
          typeof rawPay.instructions === "string"
            ? rawPay.instructions
            : nextPayment.instructions,
      });
    }

    let nextContactEmail = current.contactEmail ?? "omniforgesupport@gmail.com";
    if (typeof body.contactEmail === "string") {
      const candidateEmail = normalizeEmail(body.contactEmail);
      if (candidateEmail && !isValidEmailAddress(candidateEmail)) {
        return attachObservabilityHeaders(
          NextResponse.json(
            { error: "Enter a valid public support email address." },
            { status: 400 }
          ),
          startedAt,
          reqId
        );
      }
      nextContactEmail = candidateEmail || "omniforgesupport@gmail.com";
    }

    const nextSettings: SiteSettings = {
      ...DEFAULT_SITE_SETTINGS,
      ...current,
      brandName:
        typeof body.brandName === "string"
          ? clampString(body.brandName, 80)
          : current.brandName,
      brandLogoUrl:
        typeof body.brandLogoUrl === "string"
          ? sanitizeHttpUrl(body.brandLogoUrl, { allowRelative: true }) ||
            "/logo-mark.png"
          : current.brandLogoUrl || "/logo-mark.png",
      brandLogoPublicId:
        typeof body.brandLogoUrl === "string"
          ? resolveStoredPublicId(
              body.brandLogoPublicId,
              sanitizeHttpUrl(body.brandLogoUrl, { allowRelative: true })
            ) || ""
          : current.brandLogoPublicId || "",
      heroBadge:
        typeof body.heroBadge === "string"
          ? clampString(body.heroBadge, 140)
          : current.heroBadge,
      heroHeadline:
        typeof body.heroHeadline === "string"
          ? clampString(body.heroHeadline, 220)
          : current.heroHeadline,
      heroSubheadline:
        typeof body.heroSubheadline === "string"
          ? clampString(body.heroSubheadline, 500)
          : current.heroSubheadline,
      heroMediaUrl:
        typeof body.heroMediaUrl === "string"
          ? sanitizeHttpUrl(body.heroMediaUrl, { allowRelative: true })
          : current.heroMediaUrl,
      heroMediaPublicId:
        typeof body.heroMediaUrl === "string"
          ? resolveStoredPublicId(
              body.heroMediaPublicId,
              sanitizeHttpUrl(body.heroMediaUrl, { allowRelative: true })
            ) || ""
          : current.heroMediaPublicId || "",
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
                .slice(0, 20)
                .map((e: unknown) => normalizeEmail(String(e)))
                .filter((e: string) => isValidEmailAddress(e))
            )
          )
        : current.notificationEmails,
      contactEmail: nextContactEmail,
      contactPhone:
        typeof body.contactPhone === "string"
          ? clampString(body.contactPhone, 40)
          : current.contactPhone || "",
      contactNote:
        typeof body.contactNote === "string"
          ? clampString(body.contactNote, 300)
          : current.contactNote || "",
      privacyPolicyText:
        typeof body.privacyPolicyText === "string"
          ? clampString(body.privacyPolicyText, 20000)
          : current.privacyPolicyText || "",
      termsOfServiceText:
        typeof body.termsOfServiceText === "string"
          ? clampString(body.termsOfServiceText, 20000)
          : current.termsOfServiceText || "",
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
            .slice(0, 40)
            .map((l: ClientLogoItem, idx: number) => {
              const safeLogoUrl = sanitizeHttpUrl(l.logoUrl, { allowRelative: true });
              const logoPublicId = resolveStoredPublicId(l.logoPublicId, safeLogoUrl);
              return {
                id: clampString(l.id, 64) || `logo-${Date.now()}-${idx}`,
                name: clampString(l.name, 80),
                logoUrl: safeLogoUrl,
                ...(logoPublicId ? { logoPublicId } : {}),
                websiteUrl: l.websiteUrl ? sanitizeHttpUrl(l.websiteUrl) : "",
              };
            })
        : current.clientLogos,
      socialSectionTitle:
        typeof body.socialSectionTitle === "string"
          ? clampString(body.socialSectionTitle, 120)
          : current.socialSectionTitle || "",
      socialLinks: nextSocialLinks,
      featureFlags:
        body.featureFlags && typeof body.featureFlags === "object"
          ? resolveFeatureFlags({
              ...(current.featureFlags || DEFAULT_FEATURE_FLAGS),
              ...(body.featureFlags as Record<string, unknown>),
            })
          : resolveFeatureFlags(current.featureFlags),
      payment: nextPayment,
      updatedAt: new Date().toISOString(),
    };

    await db.collection("site_settings").doc("main").set(nextSettings, { merge: true });
    invalidateShowcaseCache();
    return attachObservabilityHeaders(
      NextResponse.json({ ok: true, settings: nextSettings }),
      startedAt,
      reqId
    );
  } catch (err) {
    return safeApiError(err, "Failed to save settings.", {
      route: "/api/admin/settings:PATCH",
      req,
      actorUid: authResult.user.uid,
      requestId: reqId,
    });
  }
}
