# Design Studio Plugin Suite & Website Integration Guide

This directory integrates five curated design engineering sources into both **Antigravity** (`.agents/plugins/`) and the **OMNIFORGE** Next.js 16 + React 19 + Tailwind v4 web application (`src/`).

## Integrated Capabilities

| ID | Source Repository | Type | Local Location |
| :--- | :--- | :--- | :--- |
| `frontend-design` | `anthropics/claude-plugins-official` | Skill Bundle | `.agents/plugins/design-studio/skills/frontend-design/` |
| `ui-ux-pro-max` | `nextlevelbuilder/ui-ux-pro-max-skill` | Design Intelligence + Python CLI | `.agents/plugins/design-studio/skills/ui-ux-pro-max/` |
| `react-bits` | `DavidHDev/react-bits` | Selective Component Library | `.agents/plugins/design-studio/skills/react-bits/` + `src/components/react-bits/` |
| `stitch-skills` | `google-labs-code/stitch-skills` | Skill Bundle | `.agents/plugins/design-studio/skills/stitch-*/` |
| `stitch-mcp` | `https://stitch.googleapis.com/mcp` | Remote MCP Server | `.agents/plugins/stitch-mcp/` (disabled until `STITCH_API_KEY` set) |
| `awesome-design-md` | `VoltAgent/awesome-design-md` | Design Reference Tokens | `.agents/design-references/` + active `.agents/DESIGN.md` |

## Setup Requirements

1. **Node & Dependencies**:
   - `motion` (`motion/react`) is installed for spring/blur animations (`BlurText`).
   - Selective components (`BlurText.tsx`, `ShinyText.tsx`, `SpotlightCard.tsx`, `Magnet.tsx`) live in `src/components/react-bits/` without installing unnecessary dependencies (`ogl`, `gsap`, `matter-js`, etc.).
2. **Python 3 for UI UX Pro Max CLI**:
   - Windows hosts with Python 3 installed can invoke:
     `python .agents/plugins/design-studio/skills/ui-ux-pro-max/scripts/search.py "<query>" --design-system -p "OMNIFORGE"`
3. **Google Stitch MCP Authentication (Optional)**:
   - Visit `https://stitch.withgoogle.com` -> **Settings -> API Keys** to create an API key.
   - Add `STITCH_API_KEY=your_key_here` to `.env.local` (server-side only) and/or Vercel Environment Variables.
   - In Antigravity Customizations, open `stitch-mcp` (`customization://stitch-mcp`) and enable it once `STITCH_API_KEY` is exported in your environment.
   - Verify connectivity safely in `/admin?tab=design` -> **Verify Live Stitch MCP Auth**.
4. **Awesome DESIGN.md Brand-Safety Policy**:
   - The workspace `.agents/DESIGN.md` (currently synced to `linear.app`) supplies structural elevation, hairline border, tracking, and contrast tokens ONLY.
   - Never copy third-party logos, images, product screenshots, or trademarked copy.
