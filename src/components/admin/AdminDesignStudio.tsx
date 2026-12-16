"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Box,
  CheckCircle2,
  Cpu,
  KeyRound,
  Layers,
  Loader2,
  Palette,
  Paintbrush,
  PlugZap,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  Terminal,
  Wand2,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { authFetch } from "@/lib/api-client";
import {
  applyThemeToDocument,
  DEFAULT_SITE_THEME,
  DESIGN_THEME_PRESETS,
} from "@/lib/design-studio/theme-presets";
import type {
  DesignExecutionLog,
  DesignMdPresetSummary,
  DesignPluginEntry,
  ReactBitCatalogItem,
  SkillRouteDecision,
} from "@/lib/design-studio/registry";
import type { SiteThemeConfig, ThemeRadiusScale } from "@/types/domain";

interface DesignStudioPayload {
  plugins: DesignPluginEntry[];
  presets: DesignMdPresetSummary[];
  activeDesignPreset: string;
  siteTheme?: SiteThemeConfig;
  installedReactBits: string[];
  reactBitsCatalog: ReactBitCatalogItem[];
  environment: {
    reactVersion: string;
    nextVersion: string;
    tailwindVersion: string;
    motionInstalled: boolean;
    motionVersion: string | null;
    pythonVersion: string | null;
    stitchMcpConfigured: boolean;
    geminiConfigured?: boolean;
    stitchEndpoint: string;
  };
  logs: DesignExecutionLog[];
}

export function AdminDesignStudio() {
  const [data, setData] = useState<DesignStudioPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [banner, setBanner] = useState("");

  // Router state
  const [routerPrompt, setRouterPrompt] = useState(
    "Redesign our SaaS analytics section using Linear dark precision and animated hero text"
  );
  const [routeResult, setRouteResult] = useState<SkillRouteDecision | null>(null);

  // React Bits search state
  const [bitQuery, setBitQuery] = useState("");
  const [bitCategory, setBitCategory] = useState("All");

  // UI UX Pro Max query state
  const [uiproQuery, setUiproQuery] = useState("dark developer saas fintech");
  const [uiproOutput, setUiproOutput] = useState("");

  // Stitch check status
  const [stitchStatus, setStitchStatus] = useState<{
    connected: boolean;
    status: string;
    toolNames?: string[];
    message: string;
  } | null>(null);

  // Live website theme customizer state
  const [themeDraft, setThemeDraft] = useState<SiteThemeConfig>(DEFAULT_SITE_THEME);

  // Gemini AI Design Studio state
  const [geminiPrompt, setGeminiPrompt] = useState(
    "Futuristic dark obsidian IoT & web engineering studio with luminous emerald accents and ultra-crisp silver typography"
  );
  const [geminiModel, setGeminiModel] = useState("gemini-4-hydrogen");
  const [geminiOutput, setGeminiOutput] = useState<{
    modelUsed: string;
    themeName: string;
    rationale: string;
    generatedTheme: SiteThemeConfig;
    heroCopy: { heroBadge: string; heroHeadline: string; heroSubheadline: string };
  } | null>(null);

  // Google Stitch MCP Screen Studio state
  const [stitchPrompt, setStitchPrompt] = useState(
    "Dark mode multi-service technology agency dashboard with service bento tiles and a Hire Us drawer"
  );
  const [stitchDevice, setStitchDevice] = useState<"DESKTOP" | "MOBILE" | "TABLET">("DESKTOP");
  const [stitchScreenOutput, setStitchScreenOutput] = useState<string>("");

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
      if (json.plugins) {
        setData(json as unknown as DesignStudioPayload);
      }
      if (!res.ok) {
        throw new Error(String(json.error || "Operation failed."));
      }
      return json;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Operation failed.");
      return null;
    } finally {
      setBusyAction(null);
    }
  }

  async function handleTogglePlugin(plugin: DesignPluginEntry) {
    const enable = plugin.activationStatus !== "active";
    const json = await postStudioAction(`toggle-${plugin.id}`, {
      action: "toggle_plugin",
      pluginId: plugin.id,
      enable,
    });
    if (json) {
      setBanner(`${plugin.name} is now ${enable ? "Active" : "Paused"}.`);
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
      setBanner(
        `Applied "${presetId}" theme, colors & DESIGN.md tokens live to the entire website!`
      );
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
          ? `Applied AI-generated theme colors AND hero headline live across the website!`
          : `Live website theme saved & applied everywhere (Accent: ${saved.accentColor}, Background: ${saved.canvasBg}).`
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
        modelUsed: String(json.modelUsed || geminiModel),
        themeName: String(json.themeName || "Gemini Studio Theme"),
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
        `Gemini (${result.modelUsed}) generated "${result.themeName}" and loaded live preview. Click Save & Apply to persist.`
      );
    }
  }

  async function handleStitchGenerateScreen(e: React.FormEvent) {
    e.preventDefault();
    const json = await postStudioAction("stitch_generate_screen", {
      action: "stitch_generate_screen",
      prompt: stitchPrompt,
      deviceType: stitchDevice,
    });
    if (typeof json?.stitchResult === "string") {
      setStitchScreenOutput(json.stitchResult);
      setBanner(`Google Stitch generated ${stitchDevice} UI screen in project ${json.projectId}.`);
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
      setBanner("Reset website colors back to OMNIFORGE Obsidian + Electric Violet.");
    }
  }

  async function handleRoutePrompt(e: React.FormEvent) {
    e.preventDefault();
    const json = await postStudioAction("route_prompt", {
      action: "route_prompt",
      prompt: routerPrompt,
    });
    if (json?.decision) {
      setRouteResult(json.decision as SkillRouteDecision);
    }
  }

  async function handleRunUipro(e: React.FormEvent) {
    e.preventDefault();
    const json = await postStudioAction("run_uipro", {
      action: "run_uipro_query",
      query: uiproQuery,
    });
    if (typeof json?.output === "string") {
      setUiproOutput(json.output);
    }
  }

  async function handleCheckStitch() {
    const json = await postStudioAction("check_stitch", {
      action: "check_stitch_mcp",
    });
    if (json?.stitchCheck) {
      setStitchStatus(
        json.stitchCheck as {
          connected: boolean;
          status: string;
          toolNames?: string[];
          message: string;
        }
      );
    }
  }

  async function handleInstallReactBit(item: ReactBitCatalogItem) {
    if (!item.compatible) {
      setError(
        `"${item.name}" requires additional npm package(s): ${(item.requiredDeps || []).join(", ")}. Approve installing those dependencies first.`
      );
      return;
    }
    if (
      !confirm(
        `Install selective React Bits component "${item.name}.tsx" from DavidHDev/react-bits into src/components/react-bits/?`
      )
    ) {
      return;
    }
    const json = await postStudioAction(`bit-${item.name}`, {
      action: "install_react_bit",
      componentName: item.name,
      confirmed: true,
    });
    if (json) {
      setBanner(`Installed React Bits component "${item.name}.tsx" cleanly.`);
    }
  }

  const bitCategories = useMemo(() => {
    if (!data?.reactBitsCatalog) return ["All"];
    const cats = new Set(data.reactBitsCatalog.map((item) => item.category));
    return ["All", ...Array.from(cats)];
  }, [data?.reactBitsCatalog]);

  const filteredBits = useMemo(() => {
    if (!data?.reactBitsCatalog) return [];
    const q = bitQuery.trim().toLowerCase();
    return data.reactBitsCatalog
      .filter((item) => bitCategory === "All" || item.category === bitCategory)
      .filter(
        (item) =>
          !q ||
          item.name.toLowerCase().includes(q) ||
          item.category.toLowerCase().includes(q)
      )
      .slice(0, 36);
  }, [data?.reactBitsCatalog, bitCategory, bitQuery]);

  if (loading) {
    return (
      <div className="py-16 flex flex-col items-center justify-center gap-3 text-gray-400">
        <Loader2 className="w-6 h-6 animate-spin text-violet-400" aria-hidden="true" />
        <p className="text-xs sm:text-sm">Loading AI Design Plugin &amp; Skill Hub...</p>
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

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="font-display text-xl sm:text-2xl font-bold text-[#f7f8f8] flex items-center gap-2">
            <Wand2 className="w-5 h-5 text-violet-400" aria-hidden="true" />
            AI Design Plugins, Skills &amp; Token Registry
          </h2>
          <p className="text-xs sm:text-sm text-gray-400 mt-1">
            Unified Antigravity plugin registry &amp; website integration for Anthropic
            Frontend Design, UI UX Pro Max, React Bits, Google Stitch + MCP, and Awesome
            DESIGN.md.
          </p>
        </div>

        <Button
          variant="secondary"
          size="sm"
          loading={refreshing}
          onClick={() => void loadStudio(true)}
        >
          {!refreshing && <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />}
          Rescan Workspace
        </Button>
      </div>

      {/* Environment Compatibility Telemetry */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          {
            label: "Framework Compatibility",
            value: `Next ${data.environment.nextVersion.replace("^", "")} · React ${data.environment.reactVersion.replace("^", "")}`,
            ok: true,
          },
          {
            label: "Tailwind & Motion",
            value: `TW ${data.environment.tailwindVersion.replace("^", "")} · ${data.environment.motionInstalled ? `motion ${data.environment.motionVersion}` : "CSS only"}`,
            ok: data.environment.motionInstalled,
          },
          {
            label: "UI UX Pro Max Runtime",
            value: data.environment.pythonVersion || "Python 3 not found",
            ok: Boolean(data.environment.pythonVersion),
          },
          {
            label: "Gemini AI Studio",
            value: data.environment.geminiConfigured
              ? "GEMINI_API_KEY Active"
              : "Missing GEMINI_API_KEY",
            ok: Boolean(data.environment.geminiConfigured),
          },
          {
            label: "Google Stitch MCP",
            value: data.environment.stitchMcpConfigured
              ? "STITCH_API_KEY Active"
              : "Missing STITCH_API_KEY",
            ok: data.environment.stitchMcpConfigured,
          },
        ].map((item) => (
          <div
            key={item.label}
            className="rounded-2xl border border-[#23252A] bg-[#0F1014] p-3.5 space-y-1"
          >
            <p className="text-[11px] text-gray-400">{item.label}</p>
            <p
              className={`text-xs font-mono font-semibold truncate ${
                item.ok ? "text-emerald-300" : "text-amber-300"
              }`}
            >
              {item.value}
            </p>
          </div>
        ))}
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

      {/* 0. LIVE WEBSITE THEME & COLOR CUSTOMIZER (DIRECTLY CHANGES LIVE SITE APPEARANCE) */}
      <section className="rounded-2xl border border-violet-500/30 bg-[#0F1014] p-5 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h3 className="font-display text-base sm:text-lg font-bold text-white flex items-center gap-2">
              <Paintbrush className="w-4 h-4 text-violet-400" aria-hidden="true" />
              Live Website Theme &amp; Color Customizer
            </h3>
            <p className="text-xs text-gray-400 mt-1">
              Customize background, surfaces, borders, corner radius, and primary CTA
              button colors across the live homepage, Client Portal, Member Workspace,
              and Admin dashboard immediately.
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
              Save &amp; Apply to Live Website
            </Button>
          </div>
        </div>

        {/* One-Click Curated Color Themes */}
        <div className="space-y-2">
          <p className="text-[11px] font-mono uppercase tracking-wider text-gray-400">
            One-Click Studio Palettes (Click to Preview, then Save or auto-apply via cards below)
          </p>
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

        {/* Color Pickers Grid + Live Mini Preview */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-3">
            {[
              { key: "canvasBg" as const, label: "Main Page Background" },
              { key: "surfaceBg" as const, label: "Cards & Panel Surface" },
              { key: "surfaceAltBg" as const, label: "Inner Tiles & Inputs" },
              { key: "accentColor" as const, label: "Buttons & Primary Accent" },
              { key: "accentHoverColor" as const, label: "Hover & Focus Glow" },
              { key: "borderColor" as const, label: "Card Borders & Hairlines" },
              { key: "textPrimary" as const, label: "Primary Text & Headings" },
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
                    aria-label={`${field.label} hex code`}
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

          {/* Live Visual Preview Card */}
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
                className="px-2.5 py-0.5 text-[10px] font-mono uppercase rounded-full border"
                style={{
                  borderColor: themeDraft.accentColor,
                  color: themeDraft.accentHoverColor,
                  backgroundColor: `${themeDraft.accentColor}22`,
                }}
              >
                Live Theme Preview
              </span>
              <span className="text-[10px] font-mono opacity-65">
                {themeDraft.presetId}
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
                Previewing card surface contrast, hairline border, and CTA glow
                live before committing.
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

      {/* 0B. GEMINI AI THEME & COPY STUDIO (POWERED BY GEMINI_API_KEY ON SERVER) */}
      <section className="rounded-2xl border border-[#23252A] bg-[#0F1014] p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="font-display text-base sm:text-lg font-bold text-white flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-violet-400" aria-hidden="true" />
              Gemini AI Design Studio (Prompt &rarr; Colors, Radius &amp; Hero Copy)
            </h3>
            <p className="text-xs text-gray-400 mt-1">
              Describe your desired visual direction and Gemini generates an accessible
              WCAG AA palette, surface tokens, and hero copy you can preview and publish
              to the live site in one click.
            </p>
          </div>
          <span
            className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase ${
              data.environment.geminiConfigured
                ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                : "bg-amber-500/15 text-amber-300 border border-amber-500/30"
            }`}
          >
            {data.environment.geminiConfigured ? "Gemini Key Configured" : "Missing Key"}
          </span>
        </div>

        <form onSubmit={handleGeminiGenerate} className="space-y-3">
          <div className="flex flex-col sm:flex-row gap-2">
            <textarea
              rows={2}
              value={geminiPrompt}
              onChange={(e) => setGeminiPrompt(e.target.value)}
              placeholder="Describe colors, studio mood, accent color, and hero voice..."
              className="flex-1 rounded-xl border border-[#23252A] bg-[#08090C] px-3.5 py-2 text-xs sm:text-sm text-white focus:border-violet-500 focus:outline-none"
            />
            <div className="flex sm:flex-col gap-2 shrink-0">
              <select
                aria-label="Gemini model"
                value={geminiModel}
                onChange={(e) => setGeminiModel(e.target.value)}
                className="rounded-xl border border-[#23252A] bg-[#08090C] px-3 py-2 text-xs text-white"
              >
                <option value="gemini-4-hydrogen">gemini-4-hydrogen (auto-fallback)</option>
                <option value="gemini-4-neon">gemini-4-neon</option>
                <option value="gemini-3.5-flash">gemini-3.5-flash</option>
                <option value="gemini-3.5-flash-lite">gemini-3.5-flash-lite</option>
              </select>
              <Button
                type="submit"
                variant="primary"
                size="sm"
                loading={busyAction === "gemini_generate_theme"}
              >
                <Wand2 className="w-3.5 h-3.5" aria-hidden="true" />
                Generate with Gemini AI
              </Button>
            </div>
          </div>
        </form>

        {geminiOutput && (
          <div className="rounded-2xl border border-violet-500/35 bg-[#08090C] p-4 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-semibold text-white text-sm">
                  {geminiOutput.themeName}{" "}
                  <span className="text-[10px] font-mono text-violet-300">
                    ({geminiOutput.modelUsed})
                  </span>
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
                  Publish Colors Only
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
                  Publish Colors + Hero Copy Live
                </Button>
              </div>
            </div>

            {geminiOutput.heroCopy?.heroHeadline && (
              <div className="rounded-xl border border-white/[0.06] bg-[#0F1014] p-3 space-y-1">
                <p className="text-[10px] font-mono uppercase text-violet-300">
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

      {/* 1. Unified Plugin Registry & Lifecycle Controls */}
      <section className="space-y-4">
        <h3 className="font-display text-base sm:text-lg font-bold text-white flex items-center gap-2">
          <Layers className="w-4 h-4 text-violet-400" aria-hidden="true" />
          Unified Plugin &amp; Integration Registry ({data.plugins.length})
        </h3>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {data.plugins.map((plugin) => {
            const isActive = plugin.activationStatus === "active";
            const needsAuth = plugin.activationStatus === "requires_auth";

            return (
              <div
                key={plugin.id}
                className="rounded-2xl border border-[#23252A] bg-[#0F1014] p-4 sm:p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h4 className="font-display text-sm sm:text-base font-bold text-white">
                          {plugin.name}
                        </h4>
                        <span className="rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10px] font-mono text-gray-300">
                          {plugin.type}
                        </span>
                      </div>
                      <p className="text-[11px] font-mono text-violet-300 mt-0.5">
                        id: {plugin.id}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase ${
                          plugin.installStatus === "installed"
                            ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                            : "bg-amber-500/15 text-amber-300 border border-amber-500/30"
                        }`}
                      >
                        {plugin.installStatus}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase ${
                          isActive
                            ? "bg-violet-600/25 text-violet-200 border border-violet-500/40"
                            : needsAuth
                              ? "bg-rose-500/15 text-rose-300 border border-rose-500/30"
                              : "bg-white/[0.06] text-gray-400 border border-white/10"
                        }`}
                      >
                        {needsAuth ? "needs auth" : plugin.activationStatus}
                      </span>
                    </div>
                  </div>

                  <p className="text-xs text-gray-300 leading-relaxed">
                    {plugin.description}
                  </p>

                  <div className="rounded-xl border border-white/[0.06] bg-[#08090C] p-3 space-y-1 text-[11px] text-gray-400">
                    <p>
                      <strong className="text-gray-200">Install Method:</strong>{" "}
                      {plugin.installMethod}
                    </p>
                    <p>
                      <strong className="text-gray-200">Compatibility:</strong>{" "}
                      {plugin.compatibilityNote}
                    </p>
                    {plugin.dependencies.length > 0 && (
                      <p>
                        <strong className="text-gray-200">Dependencies:</strong>{" "}
                        {plugin.dependencies.join(", ")}
                      </p>
                    )}
                    <p className="truncate">
                      <strong className="text-gray-200">Platforms:</strong>{" "}
                      {plugin.supportedPlatforms.join(", ")}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/[0.06]">
                  <a
                    href={plugin.repository}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[11px] text-violet-300 hover:underline truncate max-w-[230px]"
                  >
                    {plugin.repository.replace("https://", "")}
                  </a>

                  <div className="flex items-center gap-2">
                    {plugin.id === "stitch-mcp" && (
                      <Button
                        variant="outline"
                        size="xs"
                        loading={busyAction === "check_stitch"}
                        onClick={handleCheckStitch}
                      >
                        <PlugZap className="w-3.5 h-3.5" aria-hidden="true" />
                        Test MCP
                      </Button>
                    )}
                    <Button
                      variant={isActive ? "secondary" : "primary"}
                      size="xs"
                      loading={busyAction === `toggle-${plugin.id}`}
                      onClick={() => handleTogglePlugin(plugin)}
                    >
                      {isActive ? "Deactivate" : "Activate"}
                    </Button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 2. Intelligent Skill Router & Google Stitch Status */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 rounded-2xl border border-[#23252A] bg-[#0F1014] p-5 space-y-4">
          <div>
            <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
              <Cpu className="w-4 h-4 text-violet-400" aria-hidden="true" />
              Intelligent Skill Router (Intent Classification + Fallbacks)
            </h3>
            <p className="text-xs text-gray-400 mt-0.5">
              Test how prompts automatically route across Frontend Design, UI UX Pro Max,
              React Bits, Google Stitch, and Awesome DESIGN.md.
            </p>
          </div>

          <form onSubmit={handleRoutePrompt} className="space-y-3">
            <label htmlFor="design-router-prompt" className="sr-only">
              Design prompt to classify
            </label>
            <textarea
              id="design-router-prompt"
              rows={2}
              value={routerPrompt}
              onChange={(e) => setRouterPrompt(e.target.value)}
              placeholder="e.g. Build a SaaS landing page / Create animated text / Generate a mobile app design..."
              className="w-full rounded-xl border border-[#23252A] bg-[#08090C] px-3.5 py-2.5 text-xs sm:text-sm text-white focus:border-violet-500 focus:outline-none"
            />
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="submit"
                variant="primary"
                size="sm"
                loading={busyAction === "route_prompt"}
              >
                Classify &amp; Route Task
              </Button>
              {[
                "Build a SaaS landing page",
                "Create animated text hero",
                "Generate a mobile application design",
                "Follow Linear-inspired design principles",
              ].map((sample) => (
                <button
                  key={sample}
                  type="button"
                  onClick={() => setRouterPrompt(sample)}
                  className="px-2.5 py-1 rounded-lg border border-white/10 bg-[#08090C] hover:border-violet-500/40 text-[11px] text-gray-300 cursor-pointer"
                >
                  {sample}
                </button>
              ))}
            </div>
          </form>

          {routeResult && (
            <div className="rounded-xl border border-violet-500/30 bg-[#08090C] p-4 space-y-2.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-white">
                  Intent: {routeResult.intent}
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {routeResult.selectedPluginIds.map((id) => (
                    <span
                      key={id}
                      className="rounded-full bg-violet-600/25 border border-violet-500/40 px-2.5 py-0.5 text-[10px] font-mono text-violet-200"
                    >
                      {id}
                    </span>
                  ))}
                </div>
              </div>
              <p className="text-gray-300">{routeResult.rationale}</p>
              {routeResult.fallbackApplied && (
                <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5 text-[11px] text-amber-200 flex items-start gap-2">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{routeResult.fallbackApplied}</span>
                </div>
              )}
              {routeResult.recommendedReactBits.length > 0 && (
                <p className="text-[11px] text-cyan-300">
                  Selected React Bits: {routeResult.recommendedReactBits.join(", ")}
                </p>
              )}
              <ul className="space-y-1 text-[11px] text-gray-400">
                {routeResult.conflictResolutions.map((rule) => (
                  <li key={rule}>• {rule}</li>
                ))}
              </ul>
            </div>
          )}
        </section>

        {/* Google Stitch MCP Credentials & Live Check */}
        <section className="lg:col-span-5 rounded-2xl border border-[#23252A] bg-[#0F1014] p-5 space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-violet-400" aria-hidden="true" />
                Google Stitch MCP Setup
              </h3>
              <p className="text-xs text-gray-400 mt-0.5">
                Endpoint:{" "}
                <code className="text-violet-300">
                  {data.environment.stitchEndpoint}
                </code>
              </p>
            </div>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase ${
                data.environment.stitchMcpConfigured
                  ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                  : "bg-amber-500/15 text-amber-300 border border-amber-500/30"
              }`}
            >
              {data.environment.stitchMcpConfigured ? "Key Set" : "Auth Missing"}
            </span>
          </div>

          <div className="rounded-xl border border-white/[0.06] bg-[#08090C] p-3.5 text-xs text-gray-300 space-y-2">
            <p>
              Stitch skills (`generate-design`, `design-md`, `react-components`) are
              installed in <code className="text-white">.agents/plugins/design-studio/</code>.
            </p>
            <p className="text-gray-400">
              For live remote screen generation via Stitch MCP, create an API key at{" "}
              <a
                href="https://stitch.withgoogle.com"
                target="_blank"
                rel="noopener noreferrer"
                className="text-violet-300 underline"
              >
                stitch.withgoogle.com
              </a>{" "}
              and set <code className="text-white">STITCH_API_KEY</code> in{" "}
              <code className="text-white">.env.local</code> (server-only, never
              committed to Git).
            </p>
          </div>

          <Button
            variant="outline"
            size="sm"
            loading={busyAction === "check_stitch"}
            onClick={handleCheckStitch}
          >
            <PlugZap className="w-3.5 h-3.5" aria-hidden="true" />
            Verify Live Stitch MCP Auth
          </Button>

          {stitchStatus && (
            <div
              className={`rounded-xl border p-3 text-xs space-y-1.5 ${
                stitchStatus.connected
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
                  : "border-amber-500/30 bg-amber-500/10 text-amber-200"
              }`}
            >
              <p className="font-semibold uppercase text-[10px]">
                Status: {stitchStatus.status}
              </p>
              <p>{stitchStatus.message}</p>
              {stitchStatus.toolNames && stitchStatus.toolNames.length > 0 && (
                <div className="flex flex-wrap gap-1 pt-1">
                  {stitchStatus.toolNames.map((t) => (
                    <span
                      key={t}
                      className="rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-mono text-emerald-200"
                    >
                      {t}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Direct Stitch MCP Screen Concept Generator */}
          <form onSubmit={handleStitchGenerateScreen} className="space-y-2.5 pt-2 border-t border-white/[0.06]">
            <p className="text-xs font-semibold text-white">
              Generate UI Screen in Google Stitch
            </p>
            <textarea
              rows={2}
              value={stitchPrompt}
              onChange={(e) => setStitchPrompt(e.target.value)}
              placeholder="Describe screen layout, services, dark mode aesthetic..."
              className="w-full rounded-xl border border-[#23252A] bg-[#08090C] px-3 py-2 text-xs text-white focus:border-violet-500 focus:outline-none"
            />
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Stitch device target"
                value={stitchDevice}
                onChange={(e) =>
                  setStitchDevice(e.target.value as "DESKTOP" | "MOBILE" | "TABLET")
                }
                className="rounded-xl border border-[#23252A] bg-[#08090C] px-2.5 py-1.5 text-xs text-white"
              >
                <option value="DESKTOP">Desktop</option>
                <option value="MOBILE">Mobile</option>
                <option value="TABLET">Tablet</option>
              </select>
              <Button
                type="submit"
                variant="primary"
                size="xs"
                loading={busyAction === "stitch_generate_screen"}
              >
                Generate Stitch Screen
              </Button>
            </div>
            {stitchScreenOutput && (
              <pre className="rounded-xl border border-white/[0.08] bg-[#08090C] p-3 text-[10px] font-mono text-gray-200 overflow-x-auto max-h-48 whitespace-pre-wrap">
                {stitchScreenOutput}
              </pre>
            )}
          </form>
        </section>
      </div>

      {/* 3. Awesome DESIGN.md Preset Selector */}
      <section className="rounded-2xl border border-[#23252A] bg-[#0F1014] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
              <Palette className="w-4 h-4 text-violet-400" aria-hidden="true" />
              Awesome DESIGN.md Token References ({data.presets.length})
            </h3>
            <p className="text-xs text-gray-400 mt-0.5">
              Select structural tokens &amp; spacing guidelines from VoltAgent/awesome-design-md.
              Protected company logos, text, and brand assets are never copied.
            </p>
          </div>
          <span className="rounded-full border border-violet-500/35 bg-violet-600/15 px-3 py-1 text-[11px] font-mono text-violet-200">
            Active: {data.activeDesignPreset}
          </span>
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
                      .slice(0, 7)
                      .map(([token, hex]) => (
                        <span
                          key={token}
                          title={`${token}: ${hex}`}
                          className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-[#11131A] px-1.5 py-0.5 text-[10px] font-mono text-gray-300"
                        >
                          <span
                            className="w-2.5 h-2.5 rounded-sm border border-white/20"
                            style={{ backgroundColor: hex }}
                          />
                          {hex}
                        </span>
                      ))}
                  </div>
                )}

                {preset.fonts.length > 0 && (
                  <p className="text-[10px] font-mono text-gray-400">
                    Fonts: {preset.fonts.slice(0, 3).join(", ")}
                  </p>
                )}
              </div>

              <Button
                variant={preset.active ? "secondary" : "primary"}
                size="xs"
                loading={busyAction === `preset-${preset.id}`}
                onClick={() => handleSelectPreset(preset.id)}
              >
                {preset.active ? "Re-Apply Live Theme + DESIGN.md" : "Apply Preset + Live Website Colors"}
              </Button>
            </div>
          ))}
        </div>
      </section>

      {/* 4. React Bits Selective Component Browser & UI UX Pro Max Runner */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 rounded-2xl border border-[#23252A] bg-[#0F1014] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
                <Box className="w-4 h-4 text-violet-400" aria-hidden="true" />
                React Bits Selective Component Browser ({data.reactBitsCatalog.length})
              </h3>
              <p className="text-xs text-gray-400 mt-0.5">
                Installed in <code className="text-white">src/components/react-bits/</code>:{" "}
                <span className="text-emerald-300 font-mono">
                  {data.installedReactBits.join(", ") || "None"}
                </span>
              </p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-2.5" aria-hidden="true" />
              <input
                type="text"
                aria-label="Search React Bits components"
                value={bitQuery}
                onChange={(e) => setBitQuery(e.target.value)}
                placeholder="Search e.g. BlurText, SpotlightCard, Magnet..."
                className="w-full rounded-xl border border-[#23252A] bg-[#08090C] pl-9 pr-3 py-2 text-xs text-white focus:border-violet-500 focus:outline-none"
              />
            </div>
            <select
              aria-label="Filter React Bits category"
              value={bitCategory}
              onChange={(e) => setBitCategory(e.target.value)}
              className="rounded-xl border border-[#23252A] bg-[#08090C] px-3 py-2 text-xs text-white"
            >
              {bitCategories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-72 overflow-y-auto pr-1">
            {filteredBits.map((item) => (
              <div
                key={item.sourcePath}
                className="rounded-xl border border-white/[0.07] bg-[#08090C] px-3 py-2.5 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-white truncate">
                    {item.name}
                  </p>
                  <p className="text-[10px] font-mono text-gray-400 truncate">
                    {item.category} · {(item.requiredDeps || ["react"]).join(", ")}
                  </p>
                </div>
                {item.installed ? (
                  <span className="rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-semibold text-emerald-300 shrink-0">
                    Installed
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={busyAction === `bit-${item.name}`}
                    onClick={() => handleInstallReactBit(item)}
                    className={`rounded-full px-2.5 py-0.5 text-[10px] border shrink-0 cursor-pointer transition disabled:opacity-50 ${
                      item.compatible
                        ? "border-violet-500/40 text-violet-200 bg-violet-600/15 hover:bg-violet-600/30"
                        : "border-amber-500/30 text-amber-300 bg-amber-500/10 hover:bg-amber-500/20"
                    }`}
                  >
                    {busyAction === `bit-${item.name}`
                      ? "Installing..."
                      : item.compatible
                        ? "Install"
                        : "Check Deps"}
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>

        {/* UI UX Pro Max Live Query Runner */}
        <section className="lg:col-span-5 rounded-2xl border border-[#23252A] bg-[#0F1014] p-5 space-y-4">
          <div>
            <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-violet-400" aria-hidden="true" />
              UI UX Pro Max Design Intelligence
            </h3>
            <p className="text-xs text-gray-400 mt-0.5">
              Query the bundled `ui-ux-pro-max` Python generator for styles, contrast,
              typography pairings, and UX checklists.
            </p>
          </div>

          <form onSubmit={handleRunUipro} className="flex gap-2">
            <input
              type="text"
              aria-label="UI UX Pro Max query keywords"
              value={uiproQuery}
              onChange={(e) => setUiproQuery(e.target.value)}
              placeholder="e.g. dark iot analytics dashboard"
              className="flex-1 rounded-xl border border-[#23252A] bg-[#08090C] px-3 py-2 text-xs text-white focus:border-violet-500 focus:outline-none"
            />
            <Button
              type="submit"
              variant="primary"
              size="xs"
              loading={busyAction === "run_uipro"}
            >
              Generate
            </Button>
          </form>

          {uiproOutput ? (
            <pre className="rounded-xl border border-white/[0.08] bg-[#08090C] p-3 text-[10px] font-mono text-gray-200 overflow-x-auto max-h-64 whitespace-pre">
              {uiproOutput}
            </pre>
          ) : (
            <div className="rounded-xl border border-dashed border-white/10 bg-[#08090C] p-4 text-xs text-gray-400">
              Click <strong>Generate</strong> to run{" "}
              <code className="text-white">search.py --design-system</code> on the live
              workspace dataset.
            </div>
          )}
        </section>
      </div>

      {/* 5. Execution & Error Logs */}
      <section className="rounded-2xl border border-[#23252A] bg-[#0F1014] p-5 space-y-3">
        <h3 className="font-display text-sm sm:text-base font-bold text-white flex items-center gap-2">
          <Terminal className="w-4 h-4 text-violet-400" aria-hidden="true" />
          Plugin Execution &amp; Diagnostic Logs ({data.logs.length})
        </h3>
        {data.logs.length === 0 ? (
          <p className="text-xs text-gray-400 flex items-center gap-1.5">
            <Activity className="w-3.5 h-3.5 text-violet-400" aria-hidden="true" />
            No Design Studio actions executed yet. Test a route, switch a DESIGN.md
            preset, or run a Stitch health check above.
          </p>
        ) : (
          <div className="space-y-1.5 max-h-56 overflow-y-auto">
            {data.logs.map((log) => (
              <div
                key={log.id}
                className="rounded-xl border border-white/[0.06] bg-[#08090C] px-3 py-2 text-[11px] flex flex-wrap items-center justify-between gap-2"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`rounded px-1.5 py-0.5 text-[9px] font-mono uppercase ${
                      log.status === "success"
                        ? "bg-emerald-500/15 text-emerald-300"
                        : log.status === "warning"
                          ? "bg-amber-500/15 text-amber-300"
                          : "bg-rose-500/15 text-rose-300"
                    }`}
                  >
                    {log.status}
                  </span>
                  <span className="font-mono text-violet-300">{log.action}</span>
                  <span className="text-gray-300 truncate">{log.detail}</span>
                </div>
                <span className="text-[10px] font-mono text-gray-500 shrink-0">
                  {new Date(log.timestamp).toLocaleTimeString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
