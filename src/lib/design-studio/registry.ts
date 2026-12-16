export type PluginCapabilityType =
  | "skill-bundle"
  | "design-intelligence"
  | "component-library"
  | "mcp-server"
  | "design-reference";

export type PluginInstallStatus = "installed" | "missing" | "partial";
export type PluginActivationStatus = "active" | "inactive" | "requires_auth";

export interface DesignPluginEntry {
  id: string;
  name: string;
  type: PluginCapabilityType;
  description: string;
  repository: string;
  website?: string;
  installMethod: string;
  dependencies: string[];
  credentialsRequired: string[];
  supportedPlatforms: string[];
  installStatus: PluginInstallStatus;
  activationStatus: PluginActivationStatus;
  compatibilityNote?: string;
  installedFilesCount?: number;
}

export interface ReactBitCatalogItem {
  id: string;
  name: string;
  category: string;
  sourcePath: string;
  installed?: boolean;
  requiredDeps?: string[];
  compatible?: boolean;
}

export interface DesignMdPresetSummary {
  id: string;
  label: string;
  description: string;
  colors: Record<string, string>;
  fonts: string[];
  active: boolean;
}

export interface DesignExecutionLog {
  id: string;
  timestamp: string;
  action: string;
  status: "success" | "warning" | "error";
  detail: string;
  actor?: string;
}

export interface SkillRouteDecision {
  intent: string;
  selectedPluginIds: string[];
  recommendedReactBits: string[];
  activeDesignPreset: string;
  conflictResolutions: string[];
  permissionChecks: string[];
  fallbackApplied: string | null;
  rationale: string;
}

export const DESIGN_PRESET_LABELS: Record<string, string> = {
  "linear.app": "Linear (Obsidian Hairline Craft)",
  vercel: "Vercel (Minimalist Monolith)",
  raycast: "Raycast (Dark Depth + Neon Focus)",
  stripe: "Stripe (Refined Technical Clarity)",
  supabase: "Supabase (Structured Grid Dark)",
  anthropic: "Anthropic (Warm Editorial Precision)",
};

export const REACT_BITS_DEP_HINTS: Record<string, string[]> = {
  BlurText: ["motion"],
  SplitText: ["gsap", "@gsap/react"],
  TextType: ["gsap"],
  Lanyard: ["@react-three/fiber", "@react-three/drei", "three"],
  ModelViewer: ["@react-three/fiber", "@react-three/drei", "three"],
  Aurora: ["ogl"],
  Particles: ["ogl"],
  Orb: ["ogl"],
  LiquidChrome: ["ogl"],
  Silk: ["@react-three/fiber", "three"],
  Prism: ["ogl"],
  SplashCursor: ["react"],
  ShinyText: ["react"],
  GradientText: ["react"],
  SpotlightCard: ["react"],
  Magnet: ["react"],
  StarBorder: ["react"],
  CountUp: ["motion"],
  FadeContent: ["motion"],
  AnimatedContent: ["gsap"],
};

export const BASE_PLUGIN_CATALOG: Omit<
  DesignPluginEntry,
  "installStatus" | "activationStatus"
>[] = [
  {
    id: "frontend-design",
    name: "Anthropic Frontend Design",
    type: "skill-bundle",
    description:
      "Studio-grade aesthetic direction, intentional typography pairing, visual hierarchy, and anti-generic UI craft.",
    repository: "https://github.com/anthropics/claude-plugins-official",
    installMethod:
      "Antigravity workspace plugin (.agents/plugins/design-studio/skills/frontend-design/SKILL.md)",
    dependencies: [],
    credentialsRequired: [],
    supportedPlatforms: ["antigravity", "claude-code", "nextjs-web"],
  },
  {
    id: "ui-ux-pro-max",
    name: "UI UX Pro Max",
    type: "design-intelligence",
    description:
      "Searchable design intelligence engine covering 80+ styles, palettes, typography pairings, UX guidelines, and contrast checklists.",
    repository: "https://github.com/nextlevelbuilder/ui-ux-pro-max-skill",
    installMethod:
      "Skill bundle + local Python search & design-system generator scripts",
    dependencies: ["python>=3.8"],
    credentialsRequired: [],
    supportedPlatforms: [
      "antigravity",
      "claude-code",
      "cursor",
      "windsurf",
      "nextjs-web",
    ],
  },
  {
    id: "react-bits",
    name: "React Bits (TS + Tailwind)",
    type: "component-library",
    description:
      "Selective interactive React 19 + Tailwind CSS v4 components (BlurText, ShinyText, SpotlightCard, Magnet, and 239 cataloged entries).",
    repository: "https://github.com/DavidHDev/react-bits",
    website: "https://reactbits.dev/",
    installMethod:
      "Selective per-component TSX install into src/components/react-bits/ after dep inspection",
    dependencies: ["react", "tailwindcss", "motion"],
    credentialsRequired: [],
    supportedPlatforms: ["nextjs-web", "react", "antigravity"],
  },
  {
    id: "stitch-skills",
    name: "Google Stitch Skills",
    type: "skill-bundle",
    description:
      "Official Stitch agent skills for prompt enhancement, DESIGN.md extraction, taste enforcement, and React screen conversion.",
    repository: "https://github.com/google-labs-code/stitch-skills",
    installMethod:
      "Workspace plugin skills (.agents/plugins/design-studio/skills/stitch-*)",
    dependencies: [],
    credentialsRequired: [],
    supportedPlatforms: ["antigravity", "codex", "claude-code"],
  },
  {
    id: "stitch-mcp",
    name: "Google Stitch MCP Server",
    type: "mcp-server",
    description:
      "Remote Streamable HTTP MCP connection to https://stitch.googleapis.com/mcp for prompt-to-screen generation and extraction.",
    repository: "https://github.com/google-labs-code/stitch-skills",
    website: "https://stitch.withgoogle.com",
    installMethod:
      "MCP config (.agents/plugins/stitch-mcp/mcp_config.json) using server-side STITCH_API_KEY",
    dependencies: ["STITCH_API_KEY"],
    credentialsRequired: ["STITCH_API_KEY"],
    supportedPlatforms: ["antigravity", "cursor", "claude-code"],
  },
  {
    id: "awesome-design-md",
    name: "Awesome DESIGN.md",
    type: "design-reference",
    description:
      "Curated DESIGN.md token references (Linear, Vercel, Raycast, Stripe, Supabase, Anthropic) applied without copying third-party branding.",
    repository: "https://github.com/VoltAgent/awesome-design-md",
    website: "https://getdesign.md/",
    installMethod:
      "Curated .agents/design-references/*/DESIGN.md synced to active .agents/DESIGN.md",
    dependencies: [],
    credentialsRequired: [],
    supportedPlatforms: ["antigravity", "nextjs-web"],
  },
];

export function parseDesignMdTokens(rawMarkdown: string): {
  description: string;
  colors: Record<string, string>;
  fonts: string[];
} {
  const colors: Record<string, string> = {};
  const fonts: string[] = [];
  let description = "";

  const descMatch = rawMarkdown.match(/description:\s*"([^"]+)"/);
  if (descMatch?.[1]) {
    description = descMatch[1].trim();
  }

  const hexMatches = rawMarkdown.matchAll(
    /^\s{2,4}([a-zA-Z0-9_-]+):\s*"?(#[0-9a-fA-F]{3,8})"?/gm
  );
  for (const m of hexMatches) {
    if (m[1] && m[2] && !colors[m[1]]) {
      colors[m[1]] = m[2];
    }
  }

  const fontMatches = rawMarkdown.matchAll(/fontFamily:\s*([^\r\n]+)/g);
  for (const m of fontMatches) {
    const clean = (m[1] || "").trim().replace(/^["']|["']$/g, "");
    if (clean && !fonts.includes(clean)) {
      fonts.push(clean);
    }
  }

  // Fallback for prose-style DESIGN.md files without YAML color map
  if (Object.keys(colors).length === 0) {
    const inlineHex = rawMarkdown.match(/#[0-9a-fA-F]{6}\b/g) || [];
    inlineHex.slice(0, 8).forEach((hex, idx) => {
      colors[`token-${idx + 1}`] = hex;
    });
  }

  if (!description) {
    const lines = rawMarkdown
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith("#") && !l.startsWith("---") && !l.endsWith(":"));
    description = (lines[0] || "Curated DESIGN.md visual architecture specification.").slice(0, 240);
  }

  return { description, colors, fonts };
}

export function routeDesignTask(
  prompt: string,
  options: {
    activeDesignPreset: string;
    stitchMcpConnected: boolean;
    disabledPluginIds: string[];
    installedReactBits: string[];
  }
): SkillRouteDecision {
  const q = prompt.trim().toLowerCase();
  const disabled = new Set(options.disabledPluginIds);
  const selected = new Set<string>();
  const recommendedReactBits: string[] = [];
  const conflictResolutions: string[] = [
    "Brand Lock: Preserve OMNIFORGE logo, name, and copy regardless of DESIGN.md preset.",
  ];
  const permissionChecks: string[] = [];
  let intent = "General Frontend Enhancement";
  let fallbackApplied: string | null = null;

  const wantsMobileOrScreen =
    /\b(mobile app\w*|application design|app screen\w*|wireframe\w*|screen concept\w*|mockup\w*|stitch)\b/.test(
      q
    ) || /\bgenerate\b.*\b(screen|mobile|application|app)\b/.test(q);
  const wantsAnimation =
    /\b(animat\w*|text effect\w*|shiny|blur text|spotlight|magnet|shader\w*|particles|aurora|border glow|motion)\b/.test(
      q
    );
  const wantsDesignMd =
    /\b(design\.md|linear|vercel|raycast|stripe|supabase|anthropic|token\w*|inspired|inspiration)\b/.test(
      q
    );
  const wantsRedesign =
    /\b(redesign\w*|dashboard\w*|portal\w*|refactor ui|admin|existing)\b/.test(q);
  const wantsLandingOrSaas =
    /\b(saas|landing\w*|hero|website\w*|page|pricing|showcase|bento)\b/.test(q);

  if (wantsMobileOrScreen) {
    intent = "Application Screen Generation & Design";
    if (options.stitchMcpConnected && !disabled.has("stitch-mcp")) {
      selected.add("stitch-mcp");
      selected.add("stitch-skills");
      permissionChecks.push(
        "External Service: Will invoke https://stitch.googleapis.com/mcp using server-side STITCH_API_KEY."
      );
    } else {
      fallbackApplied =
        "Google Stitch MCP is unavailable (STITCH_API_KEY missing or plugin disabled). Falling back cleanly to Frontend Design + UI UX Pro Max.";
    }
    selected.add("ui-ux-pro-max");
    selected.add("frontend-design");
  } else if (wantsAnimation) {
    intent = "Interactive & Animated Component Craft";
    selected.add("react-bits");
    if (q.includes("text") || q.includes("blur")) recommendedReactBits.push("BlurText");
    if (q.includes("shiny") || q.includes("badge")) recommendedReactBits.push("ShinyText");
    if (q.includes("card") || q.includes("spotlight")) recommendedReactBits.push("SpotlightCard");
    if (q.includes("button") || q.includes("magnet")) recommendedReactBits.push("Magnet");
    if (recommendedReactBits.length === 0) {
      recommendedReactBits.push("BlurText", "SpotlightCard");
    }
    conflictResolutions.push(
      "Accessibility Lock: Reduced-motion media queries remain active across all animated React Bits components."
    );
  } else if (wantsDesignMd) {
    intent = "DESIGN.md Reference Token Application";
    selected.add("awesome-design-md");
    selected.add("frontend-design");
    conflictResolutions.push(
      `Active reference (${options.activeDesignPreset}): Extract palette/surface/tracking tokens only; never copy third-party logos or trademarks.`
    );
  } else if (wantsRedesign) {
    intent = "Existing Architecture-Preserving Redesign";
    selected.add("frontend-design");
    selected.add("ui-ux-pro-max");
    selected.add("awesome-design-md");
    conflictResolutions.push(
      "Business Logic Lock: Preserve existing Firebase Auth/Firestore, Cloudinary, and Gmail SMTP handlers."
    );
  } else if (wantsLandingOrSaas) {
    intent = "High-Contrast SaaS & Marketing Architecture";
    selected.add("frontend-design");
    selected.add("ui-ux-pro-max");
    if (!disabled.has("awesome-design-md")) selected.add("awesome-design-md");
  } else {
    selected.add("frontend-design");
    selected.add("ui-ux-pro-max");
  }

  for (const bit of recommendedReactBits) {
    if (!options.installedReactBits.includes(bit)) {
      permissionChecks.push(
        `Dependency Check Required before adding un-installed component "${bit}".`
      );
    }
  }

  const finalSelected = Array.from(selected).filter((id) => !disabled.has(id));
  if (finalSelected.length === 0) {
    finalSelected.push("frontend-design");
    fallbackApplied =
      fallbackApplied ||
      "Selected plugins were disabled; using core Frontend Design guidance fallback.";
  }

  return {
    intent,
    selectedPluginIds: finalSelected,
    recommendedReactBits,
    activeDesignPreset: options.activeDesignPreset,
    conflictResolutions,
    permissionChecks,
    fallbackApplied,
    rationale: `Classified "${prompt.trim().slice(0, 90)}" as "${intent}" and routed selectively to ${finalSelected.join(", ")} without loading unused tools.`,
  };
}
