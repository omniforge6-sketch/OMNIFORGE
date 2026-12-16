# Design Studio — Unified Skill Router & Governance Rules

You are extending the active agent and website using five curated design repositories:
1. `frontend-design` (`anthropics/claude-plugins-official`)
2. `ui-ux-pro-max` (`nextlevelbuilder/ui-ux-pro-max-skill`)
3. `react-bits` (`DavidHDev/react-bits`)
4. `stitch-*` (`google-labs-code/stitch-skills` + `stitch-mcp` when authenticated)
5. `awesome-design-md` (`VoltAgent/awesome-design-md`, active token reference in `.agents/DESIGN.md`)

## Intelligent Skill Router

Classify each UI or design prompt and select ONLY the minimum required capabilities:

- **SaaS / landing page / full marketing layout** -> Activate `frontend-design` + `ui-ux-pro-max` (+ consult `.agents/DESIGN.md` via `awesome-design-md`).
- **Animated typography, micro-interactions, spotlight/glow cards, shaders, backgrounds** -> Activate `react-bits`; check `resources/catalog.json` first and inspect exact npm dependencies before adding any component.
- **Screen generation / wireframing / design-prompt-to-screen concepts** -> Check Stitch MCP (`stitch-mcp`) authentication status first. If configured, pair Stitch MCP with `stitch-generate-design` / `stitch-react-components` + `ui-ux-pro-max`; if unconfigured (`STITCH_API_KEY` missing), report the gap honestly and fall back to `frontend-design` + `ui-ux-pro-max`.
- **Style inspiration ("Linear-inspired", "Vercel aesthetic", "Raycast dark polish", design tokens)** -> Read the matching `.agents/design-references/<preset>/DESIGN.md` or `.agents/DESIGN.md` via `awesome-design-md`. Apply typography, spacing, surface contrast, and border hairline principles ONLY. Never copy third-party logos, trademarks, screenshots, product names, or marketing copy.
- **Existing dashboard or component redesign** -> Inspect existing architecture and data contracts first (`Admin*Manager`, Client/Member portals, Next.js App Router constraints in root `AGENTS.md`), combine `frontend-design` + `ui-ux-pro-max` (+ selective `react-bits`), and preserve all working auth/Firestore/Cloudinary/SMTP logic.

## Windows Command & Security Guardrails

- On Windows PowerShell, invoke UI UX Pro Max search using `python` (not `python3` alias):
  `python .agents/plugins/design-studio/skills/ui-ux-pro-max/scripts/search.py "<query>" --design-system -p "OMNIFORGE"`
- Ask explicit user permission before installing new npm packages or calling unconfigured external MCP services.
- Never hardcode `STITCH_API_KEY` or any API secrets in source code, `plugin.json`, `SKILL.md`, or client bundles.
- Always run strict TypeScript verification and preserve `prefers-reduced-motion` + WCAG AA contrast (`>= 4.5:1`).
