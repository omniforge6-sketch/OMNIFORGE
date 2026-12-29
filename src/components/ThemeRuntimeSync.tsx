"use client";

import { useEffect } from "react";
import {
  applyThemeToDocument,
  DEFAULT_SITE_THEME,
  themeToCssVariables,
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
        const vars = themeToCssVariables(detail);
        for (const [key, value] of Object.entries(vars)) {
          eventRoot.style.setProperty(key, value);
        }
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
