---
name: react-bits
description: >-
  Searchable TypeScript + Tailwind component source from DavidHDev/react-bits.
  Use when adding selective animated text, interactive cards, micro-interactions,
  or shader/CSS backgrounds without bulk-installing unused packages.
---

# React Bits Selective Integration

Repository: `https://github.com/DavidHDev/react-bits` (`https://reactbits.dev/`)
Target variant for this workspace: `src/ts-tailwind/` (Next.js App Router `'use client'` + React 19 + Tailwind CSS v4).

## Workflow

1. **Discover first**: Read `./resources/catalog.json` or search inside `/admin?tab=design` -> React Bits Browser to find the specific component category (`TextAnimations`, `Components`, `Animations`, `Backgrounds`).
2. **Verify dependencies & React 19 compatibility**:
   - Currently installed in `package.json`: `motion`, `lucide-react`, `three`, `tailwindcss`.
   - Prefer components using zero extra deps or `motion/react` (`BlurText`, `ShinyText`, `GradientText`, `SpotlightCard`, `Magnet`, `StarBorder`).
   - Ask explicit user permission before running `npm install` for additional dependencies (`gsap`, `ogl`, `@react-three/fiber`, `matter-js`, etc.).
3. **Selective copy only**: Copy ONLY the requested component into `src/components/react-bits/<Name>.tsx`. Never bulk-install the entire library.
4. **Harden for Next.js & accessibility**:
   - Ensure `'use client';` directive at line 1.
   - Respect `(prefers-reduced-motion: reduce)` and clean up `requestAnimationFrame` / ResizeObserver / IntersectionObserver / window listeners on unmount.
   - Preserve crisp keyboard focus rings (`focus-visible:outline`).
