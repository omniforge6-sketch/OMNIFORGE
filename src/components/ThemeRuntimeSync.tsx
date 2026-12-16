"use client";

import { useEffect } from "react";
import {
  applyThemeToDocument,
  DEFAULT_SITE_THEME,
} from "@/lib/design-studio/theme-presets";
import type { SiteThemeConfig } from "@/types/domain";

export function ThemeRuntimeSync({
  initialTheme,
}: {
  initialTheme?: SiteThemeConfig;
}) {
  useEffect(() => {
    const resolved = initialTheme || DEFAULT_SITE_THEME;
    const root = document.documentElement;
    // Set on mount in case SSR layout cache was bypassed during client navigation
    const handler = (e: Event) => {
      const detail = (e as CustomEvent<SiteThemeConfig>).detail;
      if (detail) {
        const eventRoot = document.documentElement;
        const cardRadius =
          detail.radiusScale === "sharp"
            ? "0.625rem"
            : detail.radiusScale === "pill"
              ? "1.75rem"
              : "1.25rem";
        eventRoot.style.setProperty("--of-canvas", detail.canvasBg);
        eventRoot.style.setProperty("--of-surface-1", detail.surfaceBg);
        eventRoot.style.setProperty("--of-surface-2", detail.surfaceAltBg);
        eventRoot.style.setProperty("--of-surface-3", detail.surfaceAltBg);
        eventRoot.style.setProperty("--of-hairline", detail.borderColor);
        eventRoot.style.setProperty("--of-hairline-strong", detail.borderColor);
        eventRoot.style.setProperty("--of-accent", detail.accentColor);
        eventRoot.style.setProperty("--of-accent-hover", detail.accentHoverColor);
        eventRoot.style.setProperty("--of-ink-primary", detail.textPrimary);
        eventRoot.style.setProperty("--of-ink-muted", detail.textMuted);
        eventRoot.style.setProperty("--of-ink-subtle", detail.textMuted);
        eventRoot.style.setProperty("--of-card-radius", cardRadius);
      }
    };

    window.addEventListener("omniforge:theme-updated", handler);
    if (!root.style.getPropertyValue("--of-accent")) {
      applyThemeToDocument(resolved);
    }
    return () => {
      window.removeEventListener("omniforge:theme-updated", handler);
    };
  }, [initialTheme]);

  return null;
}
