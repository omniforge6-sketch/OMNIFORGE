import { NextRequest, NextResponse } from "next/server";
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { getAdminDb, requireRole } from "@/lib/firebase/admin";
import { getSiteSettings, invalidateShowcaseCache } from "@/lib/firestore-data";
import {
  BASE_PLUGIN_CATALOG,
  DESIGN_PRESET_LABELS,
  parseDesignMdTokens,
  REACT_BITS_DEP_HINTS,
  routeDesignTask,
  type DesignExecutionLog,
  type DesignMdPresetSummary,
  type DesignPluginEntry,
  type ReactBitCatalogItem,
} from "@/lib/design-studio/registry";
import {
  DEFAULT_SITE_THEME,
  DESIGN_THEME_PRESETS,
  sanitizeSiteTheme,
} from "@/lib/design-studio/theme-presets";
import { parseJsonObject } from "@/lib/validation";
import type { SiteThemeConfig } from "@/types/domain";

const execFileAsync = promisify(execFile);

interface PersistedDesignState {
  activeDesignPreset: string;
  disabledPluginIds: string[];
  logs: DesignExecutionLog[];
}

const DEFAULT_PERSISTED: PersistedDesignState = {
  activeDesignPreset: "linear.app",
  disabledPluginIds: ["stitch-mcp"],
  logs: [],
};

function sanitizePresetId(raw: string): string {
  const clean = raw.trim().toLowerCase();
  return Object.keys(DESIGN_PRESET_LABELS).includes(clean) ? clean : "";
}

async function fileExists(targetPath: string): Promise<boolean> {
  try {
    await fs.access(targetPath);
    return true;
  } catch {
    return false;
  }
}

async function readPackageDeps(): Promise<Record<string, string>> {
  try {
    const raw = await fs.readFile(path.join(process.cwd(), "package.json"), "utf8");
    const parsed = JSON.parse(raw) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    return {
      ...(parsed.dependencies || {}),
      ...(parsed.devDependencies || {}),
    };
  } catch {
    return {};
  }
}

async function readInstalledReactBits(): Promise<string[]> {
  try {
    const dir = path.join(process.cwd(), "src", "components", "react-bits");
    const entries = await fs.readdir(dir, { withFileTypes: true });
    return entries
      .filter((e) => e.isFile() && e.name.endsWith(".tsx"))
      .map((e) => e.name.replace(/\.tsx$/, ""));
  } catch {
    return [];
  }
}

async function readReactBitsCatalog(
  installedList: string[],
  installedDeps: Record<string, string>
): Promise<ReactBitCatalogItem[]> {
  try {
    const catalogPath = path.join(
      process.cwd(),
      ".agents",
      "plugins",
      "design-studio",
      "skills",
      "react-bits",
      "resources",
      "catalog.json"
    );
    const raw = await fs.readFile(catalogPath, "utf8");
    const cleanJson = raw.replace(/^\uFEFF/, "");
    const parsed = JSON.parse(cleanJson) as ReactBitCatalogItem[];
    return parsed.map((item) => {
      const deps = REACT_BITS_DEP_HINTS[item.name] || ["react"];
      const compatible = deps.every(
        (d) => d === "react" || d === "tailwindcss" || Boolean(installedDeps[d])
      );
      return {
        ...item,
        installed: installedList.includes(item.name),
        requiredDeps: deps,
        compatible,
      };
    });
  } catch {
    return installedList.map((name) => ({
      id: name.toLowerCase(),
      name,
      category: "Installed",
      sourcePath: `src/components/react-bits/${name}.tsx`,
      installed: true,
      requiredDeps: REACT_BITS_DEP_HINTS[name] || ["react"],
      compatible: true,
    }));
  }
}

async function readDesignPresets(
  activePresetId: string
): Promise<DesignMdPresetSummary[]> {
  const refDir = path.join(process.cwd(), ".agents", "design-references");
  const ids = Object.keys(DESIGN_PRESET_LABELS);
  const presets: DesignMdPresetSummary[] = [];

  for (const id of ids) {
    const filePath = path.join(refDir, id, "DESIGN.md");
    try {
      const content = await fs.readFile(filePath, "utf8");
      const parsed = parseDesignMdTokens(content);
      presets.push({
        id,
        label: DESIGN_PRESET_LABELS[id] || id,
        description: parsed.description,
        colors: parsed.colors,
        fonts: parsed.fonts,
        active: id === activePresetId,
      });
    } catch {
      // Skip preset if file does not exist
    }
  }
  return presets;
}

async function getPersistedState(): Promise<PersistedDesignState> {
  const db = getAdminDb();
  if (!db) return { ...DEFAULT_PERSISTED };
  try {
    const snap = await db.collection("system_config").doc("design_studio").get();
    if (!snap.exists) return { ...DEFAULT_PERSISTED };
    const data = snap.data() as Partial<PersistedDesignState>;
    return {
      activeDesignPreset:
        typeof data.activeDesignPreset === "string" && data.activeDesignPreset
          ? data.activeDesignPreset
          : DEFAULT_PERSISTED.activeDesignPreset,
      disabledPluginIds: Array.isArray(data.disabledPluginIds)
        ? data.disabledPluginIds.filter((s): s is string => typeof s === "string")
        : DEFAULT_PERSISTED.disabledPluginIds,
      logs: Array.isArray(data.logs) ? data.logs.slice(0, 25) : [],
    };
  } catch {
    return { ...DEFAULT_PERSISTED };
  }
}

async function savePersistedState(
  updater: (prev: PersistedDesignState) => PersistedDesignState
): Promise<PersistedDesignState> {
  const current = await getPersistedState();
  const next = updater(current);
  next.logs = next.logs.slice(0, 25);
  const db = getAdminDb();
  if (db) {
    await db
      .collection("system_config")
      .doc("design_studio")
      .set(
        {
          activeDesignPreset: next.activeDesignPreset,
          disabledPluginIds: next.disabledPluginIds,
          logs: next.logs,
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );
  }
  return next;
}

function makeLog(
  action: string,
  status: DesignExecutionLog["status"],
  detail: string,
  actor?: string
): DesignExecutionLog {
  return {
    id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    action,
    status,
    detail,
    actor,
  };
}

function isStitchApiKeyConfigured(): boolean {
  const raw = (process.env.STITCH_API_KEY || "").trim().replace(/^["']|["']$/g, "");
  return Boolean(raw && !raw.toLowerCase().includes("your_"));
}

function isGeminiApiKeyConfigured(): boolean {
  const raw = (process.env.GEMINI_API_KEY || "").trim().replace(/^["']|["']$/g, "");
  return Boolean(raw && !raw.toLowerCase().includes("your_"));
}

function getCleanApiKey(envVarName: "STITCH_API_KEY" | "GEMINI_API_KEY"): string {
  return (process.env[envVarName] || "").trim().replace(/^["']|["']$/g, "");
}

function extractInteractionText(payload: unknown): string {
  if (!payload || typeof payload !== "object") return "";
  const steps = (payload as { steps?: Array<{ type?: string; content?: Array<{ type?: string; text?: string }> }> }).steps;
  if (!Array.isArray(steps)) return "";
  const chunks: string[] = [];
  for (const step of steps) {
    if (step?.type === "model_output" && Array.isArray(step.content)) {
      for (const c of step.content) {
        if (typeof c?.text === "string" && c.text.trim()) {
          chunks.push(c.text);
        }
      }
    }
  }
  return chunks.join("\n").trim();
}

function parseJsonFromLlmText(rawText: string): Record<string, unknown> | null {
  const cleaned = rawText
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```$/i, "")
    .trim();
  try {
    const parsed = JSON.parse(cleaned) as unknown;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    const firstBrace = cleaned.indexOf("{");
    const lastBrace = cleaned.lastIndexOf("}");
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      try {
        const sliced = JSON.parse(cleaned.slice(firstBrace, lastBrace + 1)) as unknown;
        if (sliced && typeof sliced === "object" && !Array.isArray(sliced)) {
          return sliced as Record<string, unknown>;
        }
      } catch {
        return null;
      }
    }
  }
  return null;
}

async function callStitchMcpTool(
  apiKey: string,
  name: string,
  args: Record<string, unknown>,
  timeoutMs = 25000
): Promise<Record<string, unknown>> {
  const res = await fetch("https://stitch.googleapis.com/mcp", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": apiKey,
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: Date.now(),
      method: "tools/call",
      params: { name, arguments: args },
    }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const json = (await res.json().catch(() => null)) as {
    result?: Record<string, unknown>;
    error?: { message?: string };
  } | null;
  if (!res.ok || json?.error) {
    throw new Error(json?.error?.message || `Stitch MCP ${name} failed (HTTP ${res.status}).`);
  }
  return json?.result || {};
}

async function checkPythonVersion(): Promise<string | null> {
  for (const bin of ["python", "python3"]) {
    try {
      const { stdout, stderr } = await execFileAsync(bin, ["--version"], {
        timeout: 3000,
      });
      const text = (stdout || stderr || "").trim();
      if (text.toLowerCase().includes("python")) return text;
    } catch {
      // Try next binary
    }
  }
  return null;
}

async function buildDashboardPayload(persisted: PersistedDesignState) {
  const root = process.cwd();
  const skillsBase = path.join(root, ".agents", "plugins", "design-studio", "skills");

  const [
    hasFrontendSkill,
    hasUiProSkill,
    hasUiProScript,
    hasStitchSkill,
    hasStitchMcpConfig,
    hasActiveDesignMd,
    deps,
    installedReactBits,
    pythonVersion,
    presets,
    siteSettings,
  ] = await Promise.all([
    fileExists(path.join(skillsBase, "frontend-design", "SKILL.md")),
    fileExists(path.join(skillsBase, "ui-ux-pro-max", "SKILL.md")),
    fileExists(path.join(skillsBase, "ui-ux-pro-max", "scripts", "search.py")),
    fileExists(path.join(skillsBase, "stitch-generate-design", "SKILL.md")),
    fileExists(path.join(root, ".agents", "plugins", "stitch-mcp", "mcp_config.json")),
    fileExists(path.join(root, ".agents", "DESIGN.md")),
    readPackageDeps(),
    readInstalledReactBits(),
    checkPythonVersion(),
    readDesignPresets(persisted.activeDesignPreset),
    getSiteSettings(),
  ]);

  const stitchKeyConfigured = isStitchApiKeyConfigured();
  const reactBitsCatalog = await readReactBitsCatalog(installedReactBits, deps);
  const disabledSet = new Set(persisted.disabledPluginIds);

  const plugins: DesignPluginEntry[] = BASE_PLUGIN_CATALOG.map((base) => {
    let installStatus: DesignPluginEntry["installStatus"] = "missing";
    let activationStatus: DesignPluginEntry["activationStatus"] = disabledSet.has(base.id)
      ? "inactive"
      : "active";
    let compatibilityNote = "Compatible with Next.js 16 + React 19 + Tailwind v4";
    let installedFilesCount = 0;

    if (base.id === "frontend-design") {
      installStatus = hasFrontendSkill ? "installed" : "missing";
      installedFilesCount = hasFrontendSkill ? 2 : 0;
    } else if (base.id === "ui-ux-pro-max") {
      installStatus =
        hasUiProSkill && hasUiProScript
          ? "installed"
          : hasUiProSkill
            ? "partial"
            : "missing";
      compatibilityNote = pythonVersion
        ? `Ready (${pythonVersion})`
        : "Python 3 required for local CLI generator; static data still readable";
      installedFilesCount = hasUiProScript ? 18 : 0;
    } else if (base.id === "react-bits") {
      installStatus =
        installedReactBits.length > 0 && reactBitsCatalog.length > 0
          ? "installed"
          : "partial";
      compatibilityNote = deps.motion
        ? `motion ${deps.motion} + React ${deps.react || "19"} compatible`
        : "Install `motion` only if adding spring/blur components";
      installedFilesCount = installedReactBits.length;
    } else if (base.id === "stitch-skills") {
      installStatus = hasStitchSkill ? "installed" : "missing";
      installedFilesCount = hasStitchSkill ? 6 : 0;
    } else if (base.id === "stitch-mcp") {
      installStatus = hasStitchMcpConfig ? "installed" : "missing";
      activationStatus = !stitchKeyConfigured
        ? "requires_auth"
        : disabledSet.has("stitch-mcp")
          ? "inactive"
          : "active";
      compatibilityNote = stitchKeyConfigured
        ? "STITCH_API_KEY present in server environment"
        : "Missing STITCH_API_KEY — remote MCP calls disabled until configured";
      installedFilesCount = hasStitchMcpConfig ? 2 : 0;
    } else if (base.id === "awesome-design-md") {
      installStatus =
        hasActiveDesignMd && presets.length > 0
          ? "installed"
          : presets.length > 0
            ? "partial"
            : "missing";
      compatibilityNote = `Active preset: ${persisted.activeDesignPreset} (tokens only, OMNIFORGE branding preserved)`;
      installedFilesCount = presets.length;
    }

    if (installStatus === "missing") {
      activationStatus = "inactive";
    }

    return {
      ...base,
      installStatus,
      activationStatus,
      compatibilityNote,
      installedFilesCount,
    };
  });

  return {
    plugins,
    presets,
    activeDesignPreset: persisted.activeDesignPreset,
    siteTheme: siteSettings.theme || DEFAULT_SITE_THEME,
    installedReactBits,
    reactBitsCatalog,
    environment: {
      reactVersion: deps.react || "19.x",
      nextVersion: deps.next || "16.x",
      tailwindVersion: deps.tailwindcss || "4.x",
      motionInstalled: Boolean(deps.motion),
      motionVersion: deps.motion || null,
      pythonVersion,
      stitchMcpConfigured: stitchKeyConfigured,
      geminiConfigured: isGeminiApiKeyConfigured(),
      stitchEndpoint: "https://stitch.googleapis.com/mcp",
    },
    logs: persisted.logs,
  };
}

export async function GET(req: NextRequest) {
  const authResult = await requireRole(req, ["admin"]);
  if (authResult.errorResponse) return authResult.errorResponse;

  try {
    const persisted = await getPersistedState();
    const payload = await buildDashboardPayload(persisted);
    return NextResponse.json(payload);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to load Design Studio state.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const authResult = await requireRole(req, ["admin"]);
  if (authResult.errorResponse) return authResult.errorResponse;

  const { user } = authResult;
  const parsed = await parseJsonObject(req);
  if (parsed.errorResponse) return parsed.errorResponse;
  const body = parsed.data;
  const action = String(body.action || "").trim();

  try {
    if (action === "toggle_plugin") {
      const pluginId = String(body.pluginId || "").trim();
      const enable = Boolean(body.enable);
      const validIds = new Set(BASE_PLUGIN_CATALOG.map((p) => p.id));
      if (!validIds.has(pluginId)) {
        return NextResponse.json({ error: "Unknown plugin ID." }, { status: 400 });
      }
      if (pluginId === "stitch-mcp" && enable && !isStitchApiKeyConfigured()) {
        const persisted = await savePersistedState((prev) => ({
          ...prev,
          logs: [
            makeLog(
              "toggle_plugin:stitch-mcp",
              "warning",
              "Blocked activation: STITCH_API_KEY is missing in environment.",
              user.email
            ),
            ...prev.logs,
          ],
        }));
        return NextResponse.json(
          {
            error:
              "Cannot activate Google Stitch MCP without STITCH_API_KEY in .env.local / Vercel env vars.",
            ...(await buildDashboardPayload(persisted)),
          },
          { status: 400 }
        );
      }

      const persisted = await savePersistedState((prev) => {
        const set = new Set(prev.disabledPluginIds);
        if (enable) set.delete(pluginId);
        else set.add(pluginId);
        return {
          ...prev,
          disabledPluginIds: Array.from(set),
          logs: [
            makeLog(
              `plugin:${enable ? "activate" : "deactivate"}`,
              "success",
              `${enable ? "Activated" : "Deactivated"} ${pluginId}.`,
              user.email
            ),
            ...prev.logs,
          ],
        };
      });

      return NextResponse.json(await buildDashboardPayload(persisted));
    }

    if (action === "select_design_md") {
      const presetId = sanitizePresetId(String(body.presetId || ""));
      if (!presetId) {
        return NextResponse.json(
          { error: "Invalid DESIGN.md preset ID." },
          { status: 400 }
        );
      }

      const srcFile = path.join(
        process.cwd(),
        ".agents",
        "design-references",
        presetId,
        "DESIGN.md"
      );
      if (!(await fileExists(srcFile))) {
        return NextResponse.json(
          { error: `Reference file for ${presetId} is not present on disk.` },
          { status: 404 }
        );
      }

      // Sync workspace .agents/DESIGN.md when running in a writable local environment
      let syncedDisk = false;
      try {
        const content = await fs.readFile(srcFile, "utf8");
        await fs.writeFile(
          path.join(process.cwd(), ".agents", "DESIGN.md"),
          content,
          "utf8"
        );
        syncedDisk = true;
      } catch {
        syncedDisk = false;
      }

      const now = new Date().toISOString();
      const presetTheme = sanitizeSiteTheme(
        DESIGN_THEME_PRESETS[presetId] || DEFAULT_SITE_THEME,
        DEFAULT_SITE_THEME
      );
      presetTheme.updatedAt = now;

      const db = getAdminDb();
      if (db) {
        await db
          .collection("site_settings")
          .doc("main")
          .set({ theme: presetTheme, updatedAt: now }, { merge: true });
        invalidateShowcaseCache();
      }

      const persisted = await savePersistedState((prev) => ({
        ...prev,
        activeDesignPreset: presetId,
        logs: [
          makeLog(
            "design_md:select",
            "success",
            `Applied "${presetId}" theme & colors to live website${syncedDisk ? " (+ .agents/DESIGN.md)" : ""}.`,
            user.email
          ),
          ...prev.logs,
        ],
      }));

      return NextResponse.json(await buildDashboardPayload(persisted));
    }

    if (action === "save_theme" || action === "reset_theme") {
      const db = getAdminDb();
      if (!db) {
        return NextResponse.json(
          { error: "Firestore Admin DB unavailable. Cannot persist live theme." },
          { status: 503 }
        );
      }

      const now = new Date().toISOString();
      const nextTheme: SiteThemeConfig =
        action === "reset_theme"
          ? { ...DEFAULT_SITE_THEME, updatedAt: now }
          : sanitizeSiteTheme(
              {
                ...((body.theme as Partial<SiteThemeConfig>) || {}),
                updatedAt: now,
              },
              DEFAULT_SITE_THEME
            );

      const heroCopy = body.heroCopy as
        | { heroBadge?: unknown; heroHeadline?: unknown; heroSubheadline?: unknown }
        | undefined;
      const settingsPatch: Record<string, unknown> = {
        theme: nextTheme,
        updatedAt: now,
      };
      if (action === "save_theme" && heroCopy && typeof heroCopy === "object") {
        if (typeof heroCopy.heroBadge === "string" && heroCopy.heroBadge.trim()) {
          settingsPatch.heroBadge = heroCopy.heroBadge.trim().slice(0, 140);
        }
        if (typeof heroCopy.heroHeadline === "string" && heroCopy.heroHeadline.trim()) {
          settingsPatch.heroHeadline = heroCopy.heroHeadline.trim().slice(0, 220);
        }
        if (
          typeof heroCopy.heroSubheadline === "string" &&
          heroCopy.heroSubheadline.trim()
        ) {
          settingsPatch.heroSubheadline = heroCopy.heroSubheadline.trim().slice(0, 420);
        }
      }

      await db
        .collection("site_settings")
        .doc("main")
        .set(settingsPatch, { merge: true });
      invalidateShowcaseCache();

      const persisted = await savePersistedState((prev) => ({
        ...prev,
        ...(action === "reset_theme"
          ? { activeDesignPreset: "linear.app" }
          : DESIGN_THEME_PRESETS[nextTheme.presetId]
            ? { activeDesignPreset: nextTheme.presetId }
            : {}),
        logs: [
          makeLog(
            action === "reset_theme" ? "theme:reset" : "theme:apply",
            "success",
            action === "reset_theme"
              ? "Reset live website colors & radius back to OMNIFORGE Obsidian + Electric Violet."
              : `Saved & applied live theme (${nextTheme.presetId}, accent ${nextTheme.accentColor}, canvas ${nextTheme.canvasBg}).`,
            user.email
          ),
          ...prev.logs,
        ],
      }));

      return NextResponse.json({
        ok: true,
        ...(await buildDashboardPayload(persisted)),
      });
    }

    if (action === "route_prompt") {
      const prompt = String(body.prompt || "").trim().slice(0, 500);
      if (!prompt) {
        return NextResponse.json(
          { error: "Enter a design task prompt to route." },
          { status: 400 }
        );
      }

      const current = await getPersistedState();
      const installedReactBits = await readInstalledReactBits();
      const decision = routeDesignTask(prompt, {
        activeDesignPreset: current.activeDesignPreset,
        stitchMcpConnected: isStitchApiKeyConfigured(),
        disabledPluginIds: current.disabledPluginIds,
        installedReactBits,
      });

      const persisted = await savePersistedState((prev) => ({
        ...prev,
        logs: [
          makeLog(
            "router:classify",
            decision.fallbackApplied ? "warning" : "success",
            `${decision.intent} -> [${decision.selectedPluginIds.join(", ")}]`,
            user.email
          ),
          ...prev.logs,
        ],
      }));

      return NextResponse.json({
        decision,
        ...(await buildDashboardPayload(persisted)),
      });
    }

    if (action === "run_uipro_query") {
      const query = String(body.query || "")
        .replace(/[^a-zA-Z0-9\s\-_/+]/g, " ")
        .trim()
        .slice(0, 100);
      if (!query) {
        return NextResponse.json(
          { error: "Enter search keywords (e.g. dark saas fintech glassmorphism)." },
          { status: 400 }
        );
      }

      const scriptPath = path.join(
        process.cwd(),
        ".agents",
        "plugins",
        "design-studio",
        "skills",
        "ui-ux-pro-max",
        "scripts",
        "search.py"
      );
      if (!(await fileExists(scriptPath))) {
        return NextResponse.json(
          { error: "UI UX Pro Max search.py script not installed locally." },
          { status: 404 }
        );
      }

      const pythonVer = await checkPythonVersion();
      if (!pythonVer) {
        const persisted = await savePersistedState((prev) => ({
          ...prev,
          logs: [
            makeLog(
              "uipro:query",
              "warning",
              "Python runtime unavailable in this environment for search.py.",
              user.email
            ),
            ...prev.logs,
          ],
        }));
        return NextResponse.json(
          {
            error:
              "Python 3 runtime is not available on this host. Read the bundled CSV guidelines under .agents/plugins/design-studio/skills/ui-ux-pro-max/data/.",
            ...(await buildDashboardPayload(persisted)),
          },
          { status: 503 }
        );
      }

      const bin = pythonVer.toLowerCase().startsWith("python 3") ? "python" : "python3";
      let output = "";
      try {
        const execRes = await execFileAsync(
          bin,
          [scriptPath, query, "--design-system", "-p", "OMNIFORGE"],
          { timeout: 10000 }
        );
        output = (execRes.stdout || "").trim();
      } catch {
        const fallback = await execFileAsync(
          "python",
          [scriptPath, query, "--design-system", "-p", "OMNIFORGE"],
          { timeout: 10000 }
        );
        output = (fallback.stdout || "").trim();
      }

      const persisted = await savePersistedState((prev) => ({
        ...prev,
        logs: [
          makeLog(
            "uipro:design_system",
            "success",
            `Generated UI UX Pro Max design system for "${query}".`,
            user.email
          ),
          ...prev.logs,
        ],
      }));

      return NextResponse.json({
        output,
        ...(await buildDashboardPayload(persisted)),
      });
    }

    if (action === "install_react_bit") {
      const componentName = String(body.componentName || "").trim();
      const confirmed = body.confirmed === true;
      const deps = await readPackageDeps();
      const installed = await readInstalledReactBits();
      const catalog = await readReactBitsCatalog(installed, deps);
      const entry = catalog.find(
        (c) => c.name.toLowerCase() === componentName.toLowerCase()
      );
      if (!entry) {
        return NextResponse.json(
          { error: "Component not found in catalog.json." },
          { status: 404 }
        );
      }

      const missingDeps = (entry.requiredDeps || []).filter(
        (d) => d !== "react" && d !== "tailwindcss" && !deps[d]
      );
      if (!confirmed) {
        return NextResponse.json({
          requiresPermission: true,
          component: entry,
          missingDeps,
          message:
            missingDeps.length > 0
              ? `Requires npm packages: ${missingDeps.join(", ")}`
              : `Confirm installing ${entry.name}.tsx into src/components/react-bits/.`,
        });
      }

      if (missingDeps.length > 0) {
        const persisted = await savePersistedState((prev) => ({
          ...prev,
          logs: [
            makeLog(
              "react_bits:install",
              "warning",
              `Blocked ${entry.name}: missing npm dependencies (${missingDeps.join(", ")}).`,
              user.email
            ),
            ...prev.logs,
          ],
        }));
        return NextResponse.json(
          {
            error: `Install required npm package(s) first: npm install ${missingDeps.join(" ")}`,
            ...(await buildDashboardPayload(persisted)),
          },
          { status: 400 }
        );
      }

      const safeSource = entry.sourcePath.replace(/^\/+/, "");
      if (!safeSource.startsWith("src/ts-tailwind/") || safeSource.includes("..")) {
        return NextResponse.json({ error: "Invalid upstream path." }, { status: 400 });
      }

      const rawUrl = `https://raw.githubusercontent.com/DavidHDev/react-bits/main/${safeSource}`;
      const fetchRes = await fetch(rawUrl, { signal: AbortSignal.timeout(8000) });
      if (!fetchRes.ok) {
        return NextResponse.json(
          { error: `Failed to fetch ${entry.name} from GitHub (HTTP ${fetchRes.status}).` },
          { status: 502 }
        );
      }

      const code = await fetchRes.text();
      const targetDir = path.join(process.cwd(), "src", "components", "react-bits");
      await fs.mkdir(targetDir, { recursive: true });
      await fs.writeFile(path.join(targetDir, `${entry.name}.tsx`), code, "utf8");

      const persisted = await savePersistedState((prev) => ({
        ...prev,
        logs: [
          makeLog(
            "react_bits:install",
            "success",
            `Installed ${entry.name}.tsx into src/components/react-bits/.`,
            user.email
          ),
          ...prev.logs,
        ],
      }));

      return NextResponse.json(await buildDashboardPayload(persisted));
    }

    if (action === "check_stitch_mcp") {
      if (!isStitchApiKeyConfigured()) {
        const persisted = await savePersistedState((prev) => ({
          ...prev,
          logs: [
            makeLog(
              "stitch_mcp:healthcheck",
              "warning",
              "Stitch MCP unconfigured: STITCH_API_KEY is missing.",
              user.email
            ),
            ...prev.logs,
          ],
        }));
        return NextResponse.json({
          stitchCheck: {
            connected: false,
            status: "missing_credentials",
            message:
              "STITCH_API_KEY is not set in server environment variables. Obtain a key at https://stitch.withgoogle.com -> Settings -> API Keys and add STITCH_API_KEY to .env.local or Vercel.",
          },
          ...(await buildDashboardPayload(persisted)),
        });
      }

      const apiKey = (process.env.STITCH_API_KEY || "")
        .trim()
        .replace(/^["']|["']$/g, "");
      try {
        const probe = await fetch("https://stitch.googleapis.com/mcp", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Goog-Api-Key": apiKey,
          },
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            method: "initialize",
            params: {
              protocolVersion: "2024-11-05",
              capabilities: {},
              clientInfo: { name: "omniforge-design-hub", version: "1.0.0" },
            },
          }),
          signal: AbortSignal.timeout(7000),
        });
        const initJson = (await probe.json().catch(() => null)) as {
          result?: { serverInfo?: { name?: string } };
          error?: { message?: string };
        } | null;
        const ok = probe.ok && Boolean(initJson?.result) && !initJson?.error;

        let toolNames: string[] = [];
        if (ok) {
          try {
            const toolsRes = await fetch("https://stitch.googleapis.com/mcp", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                "X-Goog-Api-Key": apiKey,
              },
              body: JSON.stringify({
                jsonrpc: "2.0",
                id: 2,
                method: "tools/list",
                params: {},
              }),
              signal: AbortSignal.timeout(6000),
            });
            const toolsData = (await toolsRes.json().catch(() => null)) as {
              result?: { tools?: Array<{ name?: string }> };
            } | null;
            if (Array.isArray(toolsData?.result?.tools)) {
              toolNames = toolsData.result.tools
                .map((t) => String(t.name || "").trim())
                .filter(Boolean)
                .slice(0, 12);
            }
          } catch {
            // Non-fatal if tools/list times out
          }
        }

        const serverName = initJson?.result?.serverInfo?.name || "Stitch MCP";
        const msg = ok
          ? `Connected to ${serverName} (HTTP ${probe.status})${toolNames.length > 0 ? ` · ${toolNames.length} tools available (${toolNames.slice(0, 4).join(", ")}${toolNames.length > 4 ? "..." : ""})` : ""}.`
          : initJson?.error?.message ||
            `Stitch MCP returned HTTP ${probe.status}. Verify STITCH_API_KEY permissions and quota.`;

        const persisted = await savePersistedState((prev) => ({
          ...prev,
          logs: [
            makeLog(
              "stitch_mcp:healthcheck",
              ok ? "success" : "error",
              msg,
              user.email
            ),
            ...prev.logs,
          ],
        }));
        return NextResponse.json({
          stitchCheck: {
            connected: ok,
            status: ok ? "connected" : "auth_or_rate_error",
            httpStatus: probe.status,
            toolNames,
            message: msg,
          },
          ...(await buildDashboardPayload(persisted)),
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Network error reaching Stitch MCP.";
        const persisted = await savePersistedState((prev) => ({
          ...prev,
          logs: [makeLog("stitch_mcp:healthcheck", "error", msg, user.email), ...prev.logs],
        }));
        return NextResponse.json({
          stitchCheck: {
            connected: false,
            status: "unreachable",
            message: msg,
          },
          ...(await buildDashboardPayload(persisted)),
        });
      }
    }

    if (action === "gemini_generate_theme") {
      if (!isGeminiApiKeyConfigured()) {
        return NextResponse.json(
          { error: "GEMINI_API_KEY is not configured in server environment variables." },
          { status: 400 }
        );
      }

      const prompt = String(body.prompt || "").trim().slice(0, 600);
      if (!prompt) {
        return NextResponse.json(
          { error: "Describe the visual theme, palette, or mood you want Gemini AI to create." },
          { status: 400 }
        );
      }

      const allowedModels = new Set([
        "gemini-4-hydrogen",
        "gemini-4-neon",
        "gemini-3.5-flash",
        "gemini-3.5-flash-lite",
      ]);
      const requestedModel = String(body.model || "gemini-4-hydrogen").trim();
      const primaryModel = allowedModels.has(requestedModel)
        ? requestedModel
        : "gemini-4-hydrogen";
      const candidates = Array.from(
        new Set([primaryModel, "gemini-3.5-flash", "gemini-3.5-flash-lite"])
      );

      const instruction = [
        "Return ONLY valid JSON with no markdown or commentary.",
        "You are a senior UI design systems architect designing a high-contrast dark theme for OMNIFORGE (IoT, Web Dev, Video Editing, Room Decoration).",
        "All colors MUST be 6-digit hex strings (#rrggbb). textPrimary against canvasBg/surfaceBg and white text (#ffffff) on accentColor buttons MUST satisfy WCAG AA contrast (>= 4.5:1).",
        "JSON schema:",
        "{",
        '  "themeName": "short 2-4 word name",',
        '  "rationale": "1 sentence explaining palette and visual feel",',
        '  "canvasBg": "#08090c",',
        '  "surfaceBg": "#0f1014",',
        '  "surfaceAltBg": "#161820",',
        '  "borderColor": "#23252a",',
        '  "accentColor": "#...",',
        '  "accentHoverColor": "#...",',
        '  "textPrimary": "#f7f8f8",',
        '  "textMuted": "#9ca3af",',
        '  "radiusScale": "sharp | rounded | pill",',
        '  "heroBadge": "short uppercase studio badge (max 6 words)",',
        '  "heroHeadline": "crisp modern headline (8-12 words)",',
        '  "heroSubheadline": "concise 1-sentence value proposition"',
        "}",
        `User design brief: ${prompt}`,
      ].join("\n");

      const geminiKey = getCleanApiKey("GEMINI_API_KEY");
      let modelUsed = "";
      let rawText = "";
      let lastError = "";

      for (const model of candidates) {
        try {
          const res = await fetch(
            "https://generativelanguage.googleapis.com/v1beta/interactions",
            {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                "x-goog-api-key": geminiKey,
              },
              body: JSON.stringify({ model, input: instruction }),
              signal: AbortSignal.timeout(18000),
            }
          );
          const json = (await res.json().catch(() => null)) as {
            error?: { message?: string; code?: string };
          } | null;

          if (!res.ok) {
            lastError =
              json?.error?.message || `Gemini HTTP ${res.status} (${model})`;
            if (res.status === 503 || res.status === 429 || res.status === 404) {
              continue;
            }
            break;
          }

          const extracted = extractInteractionText(json);
          if (extracted) {
            modelUsed = model;
            rawText = extracted;
            break;
          }
          lastError = `Empty response returned by ${model}.`;
        } catch (err) {
          lastError =
            err instanceof Error ? err.message : `Request failed for ${model}.`;
        }
      }

      if (!rawText) {
        const persisted = await savePersistedState((prev) => ({
          ...prev,
          logs: [
            makeLog(
              "gemini:generate_theme",
              "error",
              lastError || "Gemini API could not generate a response.",
              user.email
            ),
            ...prev.logs,
          ],
        }));
        return NextResponse.json(
          {
            error: lastError || "Gemini API is currently busy. Please retry.",
            ...(await buildDashboardPayload(persisted)),
          },
          { status: 502 }
        );
      }

      const parsedJson = parseJsonFromLlmText(rawText);
      if (!parsedJson) {
        return NextResponse.json(
          { error: "Gemini returned non-JSON output. Try a clearer design prompt." },
          { status: 502 }
        );
      }

      const generatedTheme = sanitizeSiteTheme(
        {
          presetId: `gemini:${String(parsedJson.themeName || "studio").slice(0, 32)}`,
          canvasBg: String(parsedJson.canvasBg || ""),
          surfaceBg: String(parsedJson.surfaceBg || ""),
          surfaceAltBg: String(parsedJson.surfaceAltBg || ""),
          borderColor: String(parsedJson.borderColor || ""),
          accentColor: String(parsedJson.accentColor || ""),
          accentHoverColor: String(parsedJson.accentHoverColor || ""),
          textPrimary: String(parsedJson.textPrimary || ""),
          textMuted: String(parsedJson.textMuted || ""),
          radiusScale:
            parsedJson.radiusScale === "sharp" || parsedJson.radiusScale === "pill"
              ? parsedJson.radiusScale
              : "rounded",
        },
        DEFAULT_SITE_THEME
      );

      const heroCopy = {
        heroBadge: String(parsedJson.heroBadge || "").trim().slice(0, 140),
        heroHeadline: String(parsedJson.heroHeadline || "").trim().slice(0, 220),
        heroSubheadline: String(parsedJson.heroSubheadline || "").trim().slice(0, 420),
      };
      const rationale = String(parsedJson.rationale || "").trim().slice(0, 400);

      const persisted = await savePersistedState((prev) => ({
        ...prev,
        logs: [
          makeLog(
            "gemini:generate_theme",
            "success",
            `Generated "${generatedTheme.presetId}" via ${modelUsed} (accent ${generatedTheme.accentColor}).`,
            user.email
          ),
          ...prev.logs,
        ],
      }));

      return NextResponse.json({
        ok: true,
        modelUsed,
        themeName: String(parsedJson.themeName || "Gemini Studio Theme"),
        rationale,
        generatedTheme,
        heroCopy,
        ...(await buildDashboardPayload(persisted)),
      });
    }

    if (action === "stitch_generate_screen") {
      if (!isStitchApiKeyConfigured()) {
        return NextResponse.json(
          { error: "STITCH_API_KEY is missing in server environment variables." },
          { status: 400 }
        );
      }

      const prompt = String(body.prompt || "").trim().slice(0, 600);
      if (!prompt) {
        return NextResponse.json(
          { error: "Enter a UI screen prompt to generate via Google Stitch." },
          { status: 400 }
        );
      }

      const deviceType =
        body.deviceType === "MOBILE" ||
        body.deviceType === "TABLET" ||
        body.deviceType === "DESKTOP"
          ? body.deviceType
          : "DESKTOP";
      const stitchKey = getCleanApiKey("STITCH_API_KEY");

      try {
        const listRes = await callStitchMcpTool(
          stitchKey,
          "list_projects",
          { filter: "view=owned", pageSize: 10 },
          15000
        );

        let projectId = "";
        const structuredList = listRes as {
          structuredContent?: { projects?: Array<{ name?: string; id?: string }> };
          content?: Array<{ text?: string }>;
        };
        const firstProj = structuredList.structuredContent?.projects?.[0];
        if (firstProj?.id) {
          projectId = String(firstProj.id);
        } else if (firstProj?.name) {
          projectId = String(firstProj.name).replace(/^projects\//, "");
        } else if (structuredList.content?.[0]?.text) {
          const match = structuredList.content[0].text.match(/projects\/([a-zA-Z0-9_-]+)/);
          if (match?.[1]) projectId = match[1];
        }

        if (!projectId) {
          const created = await callStitchMcpTool(
            stitchKey,
            "create_project",
            { title: "OMNIFORGE AI Design Studio" },
            15000
          );
          const createdStruct = created as {
            structuredContent?: { name?: string; id?: string };
            content?: Array<{ text?: string }>;
          };
          projectId =
            createdStruct.structuredContent?.id ||
            String(createdStruct.structuredContent?.name || "").replace(/^projects\//, "") ||
            (createdStruct.content?.[0]?.text?.match(/projects\/([a-zA-Z0-9_-]+)/)?.[1] || "");
        }

        if (!projectId) {
          throw new Error("Could not resolve or create a Stitch workspace project ID.");
        }

        const genRes = await callStitchMcpTool(
          stitchKey,
          "generate_screen_from_text",
          {
            projectId,
            prompt,
            deviceType,
            modelId: "GEMINI_3_8_FLASH",
          },
          45000
        );

        const contentArr =
          (genRes as { content?: Array<{ text?: string; type?: string }> }).content || [];
        const rawOutput =
          contentArr.map((c) => c.text || "").filter(Boolean).join("\n") ||
          JSON.stringify(genRes, null, 2);

        const persisted = await savePersistedState((prev) => ({
          ...prev,
          logs: [
            makeLog(
              "stitch_mcp:generate_screen",
              "success",
              `Generated ${deviceType} UI concept in Stitch project ${projectId}.`,
              user.email
            ),
            ...prev.logs,
          ],
        }));

        return NextResponse.json({
          ok: true,
          projectId,
          deviceType,
          stitchResult: rawOutput.slice(0, 8000),
          ...(await buildDashboardPayload(persisted)),
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Stitch screen generation failed.";
        const persisted = await savePersistedState((prev) => ({
          ...prev,
          logs: [makeLog("stitch_mcp:generate_screen", "error", msg, user.email), ...prev.logs],
        }));
        return NextResponse.json(
          { error: msg, ...(await buildDashboardPayload(persisted)) },
          { status: 502 }
        );
      }
    }

    return NextResponse.json({ error: "Unsupported Design Studio action." }, { status: 400 });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Design Studio operation failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
