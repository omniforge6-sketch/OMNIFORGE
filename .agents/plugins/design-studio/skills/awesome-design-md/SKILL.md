---
name: awesome-design-md
description: >-
  Import curated DESIGN.md design systems from VoltAgent/awesome-design-md, extract
  palette, typography, spacing, and surface rules into the project, and enforce
  brand-safe visual consistency without copying protected third-party branding.
---

# Awesome DESIGN.md Reference System

Repository: `https://github.com/VoltAgent/awesome-design-md` (`https://getdesign.md/`)

## Installed Workspace References

- Active Workspace Reference: `.agents/DESIGN.md` (currently synced to `linear.app`)
- Cached Library References: `.agents/design-references/{linear.app,vercel,raycast,stripe,supabase,anthropic}/DESIGN.md`

## Rules When Applying a DESIGN.md Reference

1. **Read First**: Inspect `.agents/DESIGN.md` before styling new sections or tokens.
2. **Extract Tokens Only**: Apply elevation surface steps, hairline border hierarchy, type tracking scale, spacing rhythm, and contrast ratios.
3. **Brand Safety (Strict)**: Never copy another company's trademarks, brand names, logos, product screenshots, icons, or proprietary copy into the codebase. Keep OMNIFORGE's brand (`OMNIFORGE`, `/logo-mark.png`, `#7C3AED` electric violet primary CTA accent) cleanly layered with the chosen structural discipline.
4. **Update via Admin Design Studio**: Admins can switch presets or import additional curated `DESIGN.md` systems in `/admin?tab=design` (or update `.agents/DESIGN.md`).
