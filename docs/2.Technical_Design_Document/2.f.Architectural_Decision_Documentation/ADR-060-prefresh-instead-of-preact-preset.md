# ADR-060: Use Prefresh Directly Instead of the Preact Vite Preset

**Date:** 2026-12-21
**Status:** Accepted
**Author:** FitVibe team (drafted with Claude)
**Cross-References:** ADR-014 (technology stack), `docs/dependency-update-policy.md`, Dependabot alerts #264, #265 and #266

---

## Context

`css-what` up to 8.0.0 has three advisories (GHSA-4x64-245j-54h4, GHSA-2xp8-p559-r942, GHSA-9j36-46c5-8qff). FitVibe got it only through a build tool, in both the frontend and the backoffice:

`@preact/preset-vite` → `vite-prerender-plugin` → `node-html-parser` → `css-select` → `css-what`

No upstream release has moved to a patched version, so `feature` forced `css-what` 8.1.0 on a parent that asks for `^6.1.0`. The preset loads this chain on every start, although FitVibe does not use its prerendering. Nothing from the chain reaches a shipped bundle.

Both Vite configs already map React to Preact, and Vite 8 compiles the JSX itself. What the preset still added was hot reload and the Preact devtools bridge, both in development only.

## Decision

1. The frontend and the backoffice use `@prefresh/vite`, the hot-reload plugin the preset wraps, and no longer depend on `@preact/preset-vite`.
2. Each config states what the preset set implicitly:
   - `oxc.jsx` with the automatic runtime and `preact` as import source. Prefresh otherwise falls back to classic JSX.
   - `optimizeDeps.include: ["preact"]`. Otherwise the dev server loads two copies of Preact, and hot updates arrive without changing the page.
3. The Preact test pilot (`vitest.preact.config.ts`) needs no plugin, only the same JSX setting.
4. The `css-what@6` override and its inventory entry are removed.

React builds (`USE_REACT=true`, SSR, Vitest) keep `@vitejs/plugin-react` and are not affected.

## Consequences

- `css-what` and the rest of the chain leave the lockfile (54 packages removed, 5 added), so future advisories on them no longer concern FitVibe.
- Build output is byte-identical before and after for the backoffice and for the frontend's Preact, React and SSR builds.
- Hot reload keeps component state in both apps, checked in Chrome.
- The dev server no longer injects `preact/debug`, so the Preact devtools extension and Preact's extra development warnings are off. A developer who needs them can import `preact/debug` first in `main.tsx` locally.
- The dev server prints two "Failed to resolve dependency" lines for `@prefresh/core` and `@prefresh/utils`. Prefresh asks Vite to pre-bundle them by name, which pnpm's strict layout does not allow from the app. They load unbundled and work.

## Alternatives Considered

| Option                             | Description                              | Reason Rejected                                                                                 |
| ---------------------------------- | ---------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Keep the override                  | Force `css-what` 8.1.0 on `css-select` 5 | Works today, but holds a parent two majors outside its range for a feature FitVibe does not use |
| No Preact plugin at all            | Rely on Vite alone                       | Builds are identical, but every edit in development would reload the page and lose its state    |
| Remove it from the backoffice only | Keep the preset in the frontend          | The frontend pulls in the same chain, so `css-what` and the override would stay                 |

## References

- `apps/frontend/vite.config.ts`, `apps/frontend/vitest.preact.config.ts`, `apps/backoffice/vite.config.ts`
- `pnpm-workspace.yaml`, `docs/dependency-overrides.json`

## Status Log

| Version | Date       | Change        | Author                             |
| ------- | ---------- | ------------- | ---------------------------------- |
| v1.0    | 2026-12-21 | Initial draft | FitVibe team (drafted with Claude) |
