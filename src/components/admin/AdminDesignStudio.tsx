"use client";

import { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  Loader2,
  Palette,
  Paintbrush,
  RefreshCw,
  RotateCcw,
  Save,
  Sparkles,
  Wand2,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { authFetch } from "@/lib/api-client";
import {
  applyThemeToDocument,
  DEFAULT_SITE_THEME,
  DESIGN_THEME_PRESETS,
} from "@/lib/design-studio/theme-presets";
import type { SiteThemeConfig, ThemeRadiusScale } from "@/types/domain";

interface ThemePresetSummary {
  id: string;
  label: string;
  description: string;
  colors: Record<string, string>;
  active: boolean;
}

interface DesignStudioPayload {
  presets: ThemePresetSummary[];
  activeDesignPreset: string;
  siteTheme?: SiteThemeConfig;
  environment?: {
    geminiConfigured?: boolean;
  };
}

export function AdminDesignStudio() {
  const [data, setData] = useState<DesignStudioPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [banner, setBanner] = useState("");

  const [themeDraft, setThemeDraft] = useState<SiteThemeConfig>(DEFAULT_SITE_THEME);

  const [geminiPrompt, setGeminiPrompt] = useState(
    "Modern dark obsidian studio with electric violet highlights and crisp readable text"
  );
  const [geminiModel, setGeminiModel] = useState("gemini-4-hydrogen");
  const [geminiOutput, setGeminiOutput] = useState<{
    themeName: string;
    rationale: string;
    generatedTheme: SiteThemeConfig;
    heroCopy: { heroBadge: string; heroHeadline: string; heroSubheadline: string };
  } | null>(null);

  const loadStudio = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError("");
    try {
      const res = await authFetch("/api/admin/design-studio");
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Failed to load Design Studio.");
      const payload = json as DesignStudioPayload;
      setData(payload);
      if (payload.siteTheme) {
        setThemeDraft(payload.siteTheme);
        applyThemeToDocument(payload.siteTheme);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load Design Studio.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadStudio();
  }, [loadStudio]);

  async function postStudioAction(
    actionKey: string,
    payload: Record<string, unknown>
  ): Promise<Record<string, unknown> | null> {
    setBusyAction(actionKey);
    setError("");
    setBanner("");
    try {
      const res = await authFetch("/api/admin/design-studio", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      if (json.presets) {
        setData(json as unknown as DesignStudioPayload);
      }
      if (!res.ok) {
        throw new Error(String(json.error || "Unable to update theme settings."));
      }
      return json;
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to update theme settings."
      );
      return null;
    } finally {
      setBusyAction(null);
    }
  }

  async function handleSelectPreset(presetId: string) {
    const json = await postStudioAction(`preset-${presetId}`, {
      action: "select_design_md",
      presetId,
    });
    if (json) {
      const appliedTheme = json.siteTheme as SiteThemeConfig | undefined;
      if (appliedTheme) {
        setThemeDraft(appliedTheme);
        applyThemeToDocument(appliedTheme);
      }
      setBanner("Theme updated and published across the website.");
    }
  }

  async function handleSaveCustomTheme(
    themeToSave: SiteThemeConfig = themeDraft,
    heroCopy?: { heroBadge?: string; heroHeadline?: string; heroSubheadline?: string }
  ) {
    const json = await postStudioAction("save_theme", {
      action: "save_theme",
      theme: themeToSave,
      ...(heroCopy ? { heroCopy } : {}),
    });
    if (json) {
      const saved = (json.siteTheme as SiteThemeConfig | undefined) || themeToSave;
      setThemeDraft(saved);
      applyThemeToDocument(saved);
      setBanner(
        heroCopy
          ? "New theme colors and homepage headline published live."
          : "Website colors and corner style saved and applied live."
      );
    }
  }

  async function handleGeminiGenerate(e: React.FormEvent) {
    e.preventDefault();
    const json = await postStudioAction("gemini_generate_theme", {
      action: "gemini_generate_theme",
      prompt: geminiPrompt,
      model: geminiModel,
    });
    if (json?.generatedTheme) {
      const result = {
        themeName: String(json.themeName || "Custom AI Theme"),
        rationale: String(json.rationale || ""),
        generatedTheme: json.generatedTheme as SiteThemeConfig,
        heroCopy: (json.heroCopy as {
          heroBadge: string;
          heroHeadline: string;
          heroSubheadline: string;
        }) || { heroBadge: "", heroHeadline: "", heroSubheadline: "" },
      };
      setGeminiOutput(result);
      setThemeDraft(result.generatedTheme);
      applyThemeToDocument(result.generatedTheme);
      setBanner(
        `Previewing "${result.themeName}". Click Save & Apply to publish it live.`
      );
    }
  }

  async function handleResetTheme() {
    const json = await postStudioAction("reset_theme", {
      action: "reset_theme",
    });
    if (json) {
      const reset = (json.siteTheme as SiteThemeConfig | undefined) || DEFAULT_SITE_THEME;
      setThemeDraft(reset);
      applyThemeToDocument(reset);
      setBanner("Restored default Obsidian + Electric Violet website theme.");
    }
  }

  if (loading) {
    return (
      <div className="py-16 flex flex-col items-center justify-center gap-3 text-gray-400">
        <Loader2 className="w-6 h-6 animate-spin text-violet-400" aria-hidden="true" />
        <p className="text-xs sm:text-sm">Loading Design Studio...</p>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-6 text-sm text-rose-300 space-y-3">
        <p>{error || "Could not load Design Studio."}</p>
        <Button variant="secondary" size="xs" onClick={() => void loadStudio()}>
          Retry
        </Button>
      </div>
    );
  }

  const aiAvailable = Boolean(data.environment?.geminiConfigured);

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="font-display text-xl sm:text-2xl font-bold text-[#f7f8f8] flex items-center gap-2">
            <Wand2 className="w-5 h-5 text-violet-400" aria-hidden="true" />
            Theme &amp; Design Studio
          </h2>
          <p className="text-xs sm:text-sm text-gray-400 mt-1">
            Customize your brand colors, button accents, card roundness, or generate a
            fresh look for the live website.
          </p>
        </div>

        <Button
          variant="secondary"
          size="sm"
          loading={refreshing}
          onClick={() => void loadStudio(true)}
        >
          {!refreshing && <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />}
          Refresh
        </Button>
      </div>

      {error && (
        <div
          role="alert"
          aria-live="assertive"
          className="rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-300"
        >
          {error}
        </div>
      )}

      {banner && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-300 flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{banner}</span>
        </div>
      )}

      {/* Live Website Theme & Color Customizer */}
      <section className="rounded-2xl border border-violet-500/30 bg-[#0F1014] p-5 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h3 className="font-display text-base sm:text-lg font-bold text-white flex items-center gap-2">
              <Paintbrush className="w-4 h-4 text-violet-400" aria-hidden="true" />
              Website Colors &amp; Style
            </h3>
            <p className="text-xs text-gray-400 mt-1">
              Preview changes live below, then save to update the homepage and portals.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              size="xs"
              loading={busyAction === "reset_theme"}
              onClick={() => void handleResetTheme()}
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              Reset Default
            </Button>
            <Button
              variant="primary"
              size="xs"
              loading={busyAction === "save_theme"}
              onClick={() => void handleSaveCustomTheme(themeDraft)}
            >
              {busyAction !== "save_theme" && (
                <Save className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              Save &amp; Apply Live
            </Button>
          </div>
        </div>

        <div className="space-y-2">
          <p className="text-xs font-medium text-gray-400">Quick Color Palettes</p>
          <div className="flex flex-wrap gap-2">
            {Object.entries(DESIGN_THEME_PRESETS).map(([key, preset]) => {
              const isCurrent = themeDraft.presetId === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    setThemeDraft(preset);
                    applyThemeToDocument(preset);
                  }}
                  className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-medium transition cursor-pointer ${
                    isCurrent
                      ? "border-violet-500 bg-violet-600/20 text-white"
                      : "border-[#23252A] bg-[#08090C] text-gray-300 hover:border-white/25"
                  }`}
                >
                  <span
                    className="w-3 h-3 rounded-full border border-white/25 shrink-0"
                    style={{ backgroundColor: preset.accentColor }}
                  />
                  <span className="capitalize">{key.replace(".app", "")}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-3">
            {[
              { key: "canvasBg" as const, label: "Page Background" },
              { key: "surfaceBg" as const, label: "Card Background" },
              { key: "surfaceAltBg" as const, label: "Secondary Panels" },
              { key: "accentColor" as const, label: "Primary Button Color" },
              { key: "accentHoverColor" as const, label: "Hover Highlight Color" },
              { key: "borderColor" as const, label: "Card Border Color" },
              { key: "textPrimary" as const, label: "Heading & Text Color" },
            ].map((field) => (
              <div
                key={field.key}
                className="rounded-xl border border-[#23252A] bg-[#08090C] p-3 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-xs font-medium text-white truncate">
                    {field.label}
                  </p>
                  <input
                    type="text"
                    aria-label={`${field.label} color code`}
                    value={themeDraft[field.key]}
                    onChange={(e) => {
                      const next = {
                        ...themeDraft,
                        presetId: "custom",
                        [field.key]: e.target.value,
                      };
                      setThemeDraft(next);
                      if (/^#[0-9a-fA-F]{6}$/.test(e.target.value.trim())) {
                        applyThemeToDocument(next);
                      }
                    }}
                    className="mt-1 w-24 rounded-md border border-white/10 bg-[#11131A] px-2 py-0.5 text-[11px] font-mono text-gray-200 focus:outline-none focus:border-violet-500"
                  />
                </div>
                <input
                  type="color"
                  aria-label={`${field.label} color picker`}
                  value={
                    /^#[0-9a-fA-F]{6}$/.test(themeDraft[field.key])
                      ? themeDraft[field.key]
                      : "#7c3aed"
                  }
                  onChange={(e) => {
                    const next = {
                      ...themeDraft,
                      presetId: "custom",
                      [field.key]: e.target.value,
                    };
                    setThemeDraft(next);
                    applyThemeToDocument(next);
                  }}
                  className="h-9 w-11 rounded-lg border border-white/15 bg-transparent cursor-pointer shrink-0"
                />
              </div>
            ))}

            <div className="rounded-xl border border-[#23252A] bg-[#08090C] p-3 space-y-1.5">
              <p className="text-xs font-medium text-white">Corner Style</p>
              <div className="flex gap-1.5">
                {(["sharp", "rounded", "pill"] as ThemeRadiusScale[]).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => {
                      const next = { ...themeDraft, radiusScale: r };
                      setThemeDraft(next);
                      applyThemeToDocument(next);
                    }}
                    className={`flex-1 py-1 rounded-lg text-[11px] capitalize border cursor-pointer transition ${
                      themeDraft.radiusScale === r
                        ? "border-violet-500 bg-violet-600/20 text-white"
                        : "border-white/10 text-gray-400 hover:text-white"
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div
            className="lg:col-span-5 p-5 border space-y-4 transition-all"
            style={{
              backgroundColor: themeDraft.canvasBg,
              borderColor: themeDraft.borderColor,
              color: themeDraft.textPrimary,
              borderRadius:
                themeDraft.radiusScale === "sharp"
                  ? "0.625rem"
                  : themeDraft.radiusScale === "pill"
                    ? "1.75rem"
                    : "1.25rem",
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <span
                className="px-2.5 py-0.5 text-[10px] font-semibold uppercase rounded-full border"
                style={{
                  borderColor: themeDraft.accentColor,
                  color: themeDraft.accentHoverColor,
                  backgroundColor: `${themeDraft.accentColor}22`,
                }}
              >
                Live Preview
              </span>
            </div>

            <div
              className="p-4 border space-y-2"
              style={{
                backgroundColor: themeDraft.surfaceBg,
                borderColor: themeDraft.borderColor,
                borderRadius:
                  themeDraft.radiusScale === "sharp"
                    ? "0.5rem"
                    : themeDraft.radiusScale === "pill"
                      ? "1.25rem"
                      : "0.9rem",
              }}
            >
              <h4 className="font-display text-base font-bold">
                OMNIFORGE Studio Showcase
              </h4>
              <p className="text-xs" style={{ color: themeDraft.textMuted }}>
                Preview how cards, borders, text, and buttons appear across the live
                website.
              </p>
              <div className="pt-2 flex flex-wrap gap-2">
                <span
                  className="inline-flex items-center px-3.5 py-1.5 rounded-lg text-xs font-semibold text-white"
                  style={{ backgroundColor: themeDraft.accentColor }}
                >
                  Hire Us &rarr;
                </span>
                <span
                  className="inline-flex items-center px-3.5 py-1.5 rounded-lg text-xs font-medium border"
                  style={{
                    backgroundColor: themeDraft.surfaceAltBg,
                    borderColor: themeDraft.borderColor,
                    color: themeDraft.textPrimary,
                  }}
                >
                  Explore Services
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* AI Theme & Copy Assistant */}
      {aiAvailable && (
        <section className="rounded-2xl border border-[#23252A] bg-[#0F1014] p-5 space-y-4">
          <div>
            <h3 className="font-display text-base sm:text-lg font-bold text-white flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-violet-400" aria-hidden="true" />
              AI Theme &amp; Headline Generator
            </h3>
            <p className="text-xs text-gray-400 mt-1">
              Describe the mood or colors you want, and AI will generate a matching theme
              and homepage headline you can preview and apply in one click.
            </p>
          </div>

          <form onSubmit={handleGeminiGenerate} className="space-y-3">
            <div className="flex flex-col sm:flex-row gap-2">
              <textarea
                rows={2}
                value={geminiPrompt}
                onChange={(e) => setGeminiPrompt(e.target.value)}
                placeholder="Describe desired colors, mood, and style..."
                className="flex-1 rounded-xl border border-[#23252A] bg-[#08090C] px-3.5 py-2 text-xs sm:text-sm text-white focus:border-violet-500 focus:outline-none"
              />
              <div className="flex sm:flex-col gap-2 shrink-0">
                <select
                  aria-label="AI quality mode"
                  value={geminiModel}
                  onChange={(e) => setGeminiModel(e.target.value)}
                  className="rounded-xl border border-[#23252A] bg-[#08090C] px-3 py-2 text-xs text-white"
                >
                  <option value="gemini-4-hydrogen">Balanced AI</option>
                  <option value="gemini-4-neon">Creative AI</option>
                  <option value="gemini-3.5-flash">Fast AI</option>
                </select>
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  loading={busyAction === "gemini_generate_theme"}
                >
                  <Wand2 className="w-3.5 h-3.5" aria-hidden="true" />
                  Generate Theme
                </Button>
              </div>
            </div>
          </form>

          {geminiOutput && (
            <div className="rounded-2xl border border-violet-500/35 bg-[#08090C] p-4 space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-semibold text-white text-sm">
                    {geminiOutput.themeName}
                  </p>
                  <p className="text-gray-400 mt-0.5">{geminiOutput.rationale}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="secondary"
                    size="xs"
                    loading={busyAction === "save_theme"}
                    onClick={() =>
                      void handleSaveCustomTheme(geminiOutput.generatedTheme)
                    }
                  >
                    Apply Colors Only
                  </Button>
                  <Button
                    variant="primary"
                    size="xs"
                    loading={busyAction === "save_theme"}
                    onClick={() =>
                      void handleSaveCustomTheme(
                        geminiOutput.generatedTheme,
                        geminiOutput.heroCopy
                      )
                    }
                  >
                    Apply Colors + Headline Live
                  </Button>
                </div>
              </div>

              {geminiOutput.heroCopy?.heroHeadline && (
                <div className="rounded-xl border border-white/[0.06] bg-[#0F1014] p-3 space-y-1">
                  <p className="text-[10px] font-semibold uppercase text-violet-300">
                    {geminiOutput.heroCopy.heroBadge}
                  </p>
                  <p className="font-semibold text-white">
                    {geminiOutput.heroCopy.heroHeadline}
                  </p>
                  <p className="text-gray-400">
                    {geminiOutput.heroCopy.heroSubheadline}
                  </p>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* Curated Style Presets */}
      {data.presets.length > 0 && (
        <section className="rounded-2xl border border-[#23252A] bg-[#0F1014] p-5 space-y-4">
          <div>
            <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
              <Palette className="w-4 h-4 text-violet-400" aria-hidden="true" />
              Curated Studio Themes ({data.presets.length})
            </h3>
            <p className="text-xs text-gray-400 mt-0.5">
              Switch the overall look of your website with one click.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {data.presets.map((preset) => (
              <div
                key={preset.id}
                className={`rounded-2xl border p-4 flex flex-col justify-between gap-3 ${
                  preset.active
                    ? "border-violet-500/70 bg-[#14151E]"
                    : "border-[#23252A] bg-[#08090C]"
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="font-display text-sm font-bold text-white">
                      {preset.label}
                    </h4>
                    {preset.active && (
                      <span className="rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                        Active
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-gray-400 line-clamp-3">
                    {preset.description}
                  </p>

                  {Object.keys(preset.colors).length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {Object.entries(preset.colors)
                        .slice(0, 6)
                        .map(([token, hex]) => (
                          <span
                            key={token}
                            className="w-4 h-4 rounded-full border border-white/25"
                            style={{ backgroundColor: hex }}
                          />
                        ))}
                    </div>
                  )}
                </div>

                <Button
                  variant={preset.active ? "secondary" : "primary"}
                  size="xs"
                  loading={busyAction === `preset-${preset.id}`}
                  onClick={() => handleSelectPreset(preset.id)}
                >
                  {preset.active ? "Re-Apply Theme" : "Apply Theme"}
                </Button>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
