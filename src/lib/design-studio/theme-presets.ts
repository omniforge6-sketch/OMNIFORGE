import type { SiteThemeConfig, ThemeRadiusScale } from "@/types/domain";

export const DEFAULT_SITE_THEME: SiteThemeConfig = {
  presetId: "omniforge-default",
  canvasBg: "#0b0c10",
  surfaceBg: "#11141a",
  surfaceAltBg: "#171c26",
  borderColor: "#2a3242",
  accentColor: "#7c3aed",
  accentHoverColor: "#6d28d9",
  textPrimary: "#f4f6fa",
  textMuted: "#a3aec2",
  radiusScale: "rounded",
};

export const DESIGN_THEME_PRESETS: Record<string, SiteThemeConfig> = {
  "omniforge-default": DEFAULT_SITE_THEME,
  "linear.app": {
    presetId: "linear.app",
    canvasBg: "#08090c",
    surfaceBg: "#0f1014",
    surfaceAltBg: "#17181f",
    borderColor: "#23252a",
    accentColor: "#5e6ad2",
    accentHoverColor: "#717ce0",
    textPrimary: "#f7f8f8",
    textMuted: "#9ca3af",
    radiusScale: "sharp",
  },
  vercel: {
    presetId: "vercel",
    canvasBg: "#000000",
    surfaceBg: "#0a0a0a",
    surfaceAltBg: "#141414",
    borderColor: "#262626",
    accentColor: "#0066cc",
    accentHoverColor: "#007cf0",
    textPrimary: "#fafafa",
    textMuted: "#a1a1aa",
    radiusScale: "sharp",
  },
  raycast: {
    presetId: "raycast",
    canvasBg: "#07080a",
    surfaceBg: "#101116",
    surfaceAltBg: "#181a20",
    borderColor: "#272932",
    accentColor: "#d9383a",
    accentHoverColor: "#ef4444",
    textPrimary: "#f7f8f8",
    textMuted: "#9ca3af",
    radiusScale: "rounded",
  },
  stripe: {
    presetId: "stripe",
    canvasBg: "#0a0d16",
    surfaceBg: "#111626",
    surfaceAltBg: "#182035",
    borderColor: "#242e48",
    accentColor: "#5b53ff",
    accentHoverColor: "#746eff",
    textPrimary: "#f8fafc",
    textMuted: "#94a3b8",
    radiusScale: "rounded",
  },
  supabase: {
    presetId: "supabase",
    canvasBg: "#0b0f0e",
    surfaceBg: "#121716",
    surfaceAltBg: "#18201e",
    borderColor: "#232e2b",
    accentColor: "#059669",
    accentHoverColor: "#10b981",
    textPrimary: "#f3f7f5",
    textMuted: "#9aa8a2",
    radiusScale: "rounded",
  },
  anthropic: {
    presetId: "anthropic",
    canvasBg: "#12100e",
    surfaceBg: "#1b1815",
    surfaceAltBg: "#24201b",
    borderColor: "#332c25",
    accentColor: "#c25937",
    accentHoverColor: "#d96b47",
    textPrimary: "#f6f3ee",
    textMuted: "#b8aea2",
    radiusScale: "pill",
  },
};

export function sanitizeHexColor(raw: unknown, fallback: string): string {
  if (typeof raw !== "string") return fallback;
  const trimmed = raw.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(trimmed)) return trimmed;
  if (/^#[0-9a-f]{3}$/.test(trimmed)) {
    return `#${trimmed[1]}${trimmed[1]}${trimmed[2]}${trimmed[2]}${trimmed[3]}${trimmed[3]}`;
  }
  return fallback;
}

export function sanitizeSiteTheme(
  raw: Partial<SiteThemeConfig> | undefined | null,
  fallback: SiteThemeConfig = DEFAULT_SITE_THEME
): SiteThemeConfig {
  const base = fallback;
  if (!raw || typeof raw !== "object") return { ...base };

  const radiusScale: ThemeRadiusScale =
    raw.radiusScale === "sharp" ||
    raw.radiusScale === "pill" ||
    raw.radiusScale === "rounded"
      ? raw.radiusScale
      : base.radiusScale;

  const presetId =
    typeof raw.presetId === "string" && raw.presetId.trim()
      ? raw.presetId.trim().slice(0, 60)
      : base.presetId;

  return {
    presetId,
    canvasBg: sanitizeHexColor(raw.canvasBg, base.canvasBg),
    surfaceBg: sanitizeHexColor(raw.surfaceBg, base.surfaceBg),
    surfaceAltBg: sanitizeHexColor(raw.surfaceAltBg, base.surfaceAltBg),
    borderColor: sanitizeHexColor(raw.borderColor, base.borderColor),
    accentColor: sanitizeHexColor(raw.accentColor, base.accentColor),
    accentHoverColor: sanitizeHexColor(raw.accentHoverColor, base.accentHoverColor),
    textPrimary: sanitizeHexColor(raw.textPrimary, base.textPrimary),
    textMuted: sanitizeHexColor(raw.textMuted, base.textMuted),
    radiusScale,
    updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : base.updatedAt,
  };
}

export function themeToCssVariables(
  theme: SiteThemeConfig
): Record<string, string> {
  const safe = sanitizeSiteTheme(theme);
  const cardRadius =
    safe.radiusScale === "sharp"
      ? "0.625rem"
      : safe.radiusScale === "pill"
        ? "1.75rem"
        : "1.25rem";

  return {
    "--of-canvas": safe.canvasBg,
    "--of-surface-1": safe.surfaceBg,
    "--of-surface-2": safe.surfaceAltBg,
    "--of-surface-3": `color-mix(in srgb, ${safe.surfaceAltBg} 96%, #ffffff)`,
    "--of-hairline": safe.borderColor,
    "--of-hairline-strong": `color-mix(in srgb, ${safe.borderColor} 92%, #ffffff)`,
    "--of-accent": safe.accentColor,
    "--of-accent-hover": safe.accentHoverColor,
    "--of-ink-primary": safe.textPrimary,
    "--of-ink-muted": safe.textMuted,
    "--of-ink-subtle": safe.textMuted,
    "--of-card-radius": cardRadius,
  };
}

export function themeToCssString(theme: SiteThemeConfig): string {
  const vars = themeToCssVariables(theme);
  const decls = Object.entries(vars)
    .map(([k, v]) => `${k}: ${v};`)
    .join(" ");
  return `:root { ${decls} }`;
}

export function applyThemeToDocument(theme: SiteThemeConfig): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  const vars = themeToCssVariables(theme);
  for (const [key, value] of Object.entries(vars)) {
    root.style.setProperty(key, value);
  }
  window.dispatchEvent(
    new CustomEvent("omniforge:theme-updated", { detail: sanitizeSiteTheme(theme) })
  );
}
