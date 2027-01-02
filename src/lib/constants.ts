import { DEFAULT_SITE_THEME } from "@/lib/design-studio/theme-presets";
import { DEFAULT_FEATURE_FLAGS } from "@/lib/feature-flags";
import { DEFAULT_PAYMENT_SETTINGS } from "@/lib/payment";
import type { SiteSettings, SocialLinkItem } from "@/types/domain";

export const DEFAULT_SOCIAL_LINKS: SocialLinkItem[] = [
  {
    id: "social-instagram",
    platform: "instagram",
    label: "Instagram",
    url: "https://www.instagram.com/omniforgeofficial/",
    active: true,
    isPlaceholder: false,
  },
  {
    id: "social-youtube",
    platform: "youtube",
    label: "YouTube",
    url: "https://www.youtube.com/@OmniForge1",
    active: true,
    isPlaceholder: false,
  },
  {
    id: "social-twitter",
    platform: "twitter",
    label: "X (Twitter)",
    url: "https://x.com/omniforge1",
    active: true,
    isPlaceholder: false,
  },
  {
    id: "social-facebook",
    platform: "facebook",
    label: "Facebook",
    url: "https://www.facebook.com/",
    active: true,
    isPlaceholder: true,
  },
  {
    id: "social-linkedin",
    platform: "linkedin",
    label: "LinkedIn",
    url: "https://www.linkedin.com/",
    active: true,
    isPlaceholder: true,
  },
];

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
  contactEmail: "omniforgesupport@gmail.com",
  contactPhone: "",
  contactNote: "Reach out anytime for project support, service questions, or orders.",
  clientLogos: [],
  socialSectionTitle: "",
  socialLinks: DEFAULT_SOCIAL_LINKS,
  theme: DEFAULT_SITE_THEME,
  featureFlags: DEFAULT_FEATURE_FLAGS,
  payment: DEFAULT_PAYMENT_SETTINGS,
  updatedAt: new Date(0).toISOString(),
};
