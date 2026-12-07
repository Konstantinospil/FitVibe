# ADR-056: The root Lighthouse version follows Dependabot, apart from @lhci's pin

**Date:** 2026-12-07
**Status:** Accepted
**Author:** FitVibe team (drafted with Claude)
**Cross-References:** ADR-018 (CI/CD), ADR-022 (comprehensive Lighthouse testing), PR #756 (Dependabot development-minor-and-patch group), `docs/dependency-update-policy.md`, `docs/dependency-overrides.json`, `docs/dependency-override-second-pass.md`, `tests/qa/dependency-governance.test.cjs`

---

## Context

The repo has two Lighthouse consumers:

| Consumer                                                                                                         | How it gets Lighthouse                                                       | Where it runs                                                 |
| ---------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------- |
| `tests/perf/run-lighthouse-authenticated.cjs`, `run-lighthouse-public-real.cjs`, `run-lighthouse-backoffice.cjs` | `import("lighthouse")`: the root `lighthouse` devDependency                  | CI (the authoritative budgets in the E2E and Lighthouse jobs) |
| `lhci autorun` (`tests/perf/run-lhci-local.mjs`, `scripts/run-ci-local.sh`, `tests/perf/lighthouserc*.json`)     | `@lhci/cli` → `@lhci/utils` 0.16.1, which pins `lighthouse` `13.6.0` exactly | Local runs                                                    |

Until now the governance test required a single Lighthouse version, `13.6.0`: the root devDependency was held at whatever `@lhci/utils` pinned. Dependabot PR #756 raised the root devDependency to `13.7.0`. `@lhci/cli` 0.16.1 is the latest release and still pins `13.6.0`, so the lockfile now resolves both versions, and the governance test failed.

Lighthouse 13.7.0 also declares `chrome-launcher ^1.2.3`. The workspace override `chrome-launcher: ^1.2.1` (which keeps `@lhci/cli` off chrome-launcher 0.13 and its rimraf 3 → glob 7 chain) had held every consumer at 1.2.1, below 13.6.0's declared `^1.2.2` as well.

## Decision

1. The root `lighthouse` devDependency stays an exact version and follows Dependabot's updates. It is not held back to match `@lhci/utils`.
2. `@lhci/utils` keeps the exact Lighthouse it pins. Two Lighthouse versions in the lockfile are allowed, and only these two: the root pin and the `@lhci/utils` pin. No `lighthouse` override is added to force one version.
3. The `chrome-launcher` override moves from `^1.2.1` to `^1.2.3`. That is still chrome-launcher 1.x, so `@lhci/cli` stays off the rimraf 3 chain, and it satisfies the range each resolved Lighthouse declares (`^1.2.2` for 13.6.0, `^1.2.3` for 13.7.0). The lockfile resolves chrome-launcher 1.2.3.
4. `tests/qa/dependency-governance.test.cjs` enforces this with no hard-coded version. It reads the root pin from `package.json` and the `@lhci/utils` pin from `pnpm-lock.yaml`, checks that the root importer resolves exactly the pinned version, and fails if the lockfile contains any other Lighthouse version. The existing ban on `lighthouse`, `zod`, `chromium-bidi>zod` and `jest` overrides stays.

## Consequences

- The CI budgets run on the newest Lighthouse Dependabot proposes, and a minor or patch Lighthouse bump no longer fails the quality gate on its own.
- Local `lhci autorun` can measure with an older Lighthouse than CI until `@lhci/cli` releases a version that pins a newer one. Score or LCP differences between the two runs can come from the engine version. CI's numbers are the authoritative ones (ADR-022).
- The lockfile carries two Lighthouse copies (and their `puppeteer-core` majors). This adds install size only to developer tooling, not to any production image.
- When `@lhci/cli` pins the same version as the root, the lockfile goes back to one copy, and the test still passes without changes.

## Alternatives Considered

| Option                                                        | Description                                                                  | Reason Rejected                                                                                                                                         |
| ------------------------------------------------------------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Keep the root at `13.6.0` and ignore Lighthouse in Dependabot | Drop the bump from #756 and wait for `@lhci/cli` to move.                    | Leaves the CI measurement engine behind on fixes; the owner chose to take Dependabot's version.                                                         |
| Add a `lighthouse: 13.7.0` override                           | Force `@lhci/utils` onto 13.7.0 as well.                                     | Goes outside `@lhci/utils`' exact pin, and the repo's policy removed this override as unneeded (second pass).                                           |
| Parent-scoped `@lhci/cli>chrome-launcher` override            | Keep the override on `@lhci/cli` only, so Lighthouse resolves its own range. | `^1.2.3` everywhere gives the same result with one global rule, and `report-dependency-relevance.cjs` does not yet understand `parent>child` selectors. |

## References

- PR #756, CI run 47765217502 (`Quality Gates`: `'13.7.0' !== '13.6.0'`)
- `lighthouse@13.7.0` `package.json`: `chrome-launcher ^1.2.3`, `puppeteer-core ^26.0.0`
- `@lhci/utils@0.16.1` `package.json`: `lighthouse 13.6.0`

## Status Log

| Version | Date       | Change                | Author       |
| ------- | ---------- | --------------------- | ------------ |
| v1.0    | 2026-12-07 | Accepted with PR #756 | FitVibe team |
