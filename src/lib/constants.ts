import type { SiteSettings } from "@/types/domain";

export const DEFAULT_SITE_SETTINGS: SiteSettings = {
  brandName: "OMNIFORGE",
  brandLogoUrl: "/logo-mark.png",
  heroBadge: "MULTI-DISCIPLINARY CREATIVE & ENGINEERING STUDIO",
  heroHeadline:
    "We engineer smart systems, high-velocity web apps, and physical spaces.",
  heroSubheadline:
    "From custom IoT hardware and full-stack web platforms to cinematic video editing and bespoke room decoration—built dynamically for modern brands.",
  heroMediaUrl: "",
  heroMediaType: "image",
  requireFeedbackModeration: true,
  notificationEmails: [],
  clientLogos: [],
  updatedAt: new Date(0).toISOString(),
};
