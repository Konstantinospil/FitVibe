# ADR-051: Releases go feature → dev → main

**Date:** 2026-12-03
**Status:** Accepted
**Author:** FitVibe team (drafted with Claude)
**Cross-References:** `README.md` (Branching and releases), `docs/CONTRIBUTING.md` §3, `docs/dependency-update-policy.md`, `.github/workflows/branch-policy.yml`, Issue #661, PRs #694, #699, #708, #709, #712, MVP plan decision D4

---

## Context

The documented flow and recent practice disagree (D4):

- **Documented:** `docs/dependency-update-policy.md` says "Use feature -> dev -> main for release promotion"; `docs/CONTRIBUTING.md` says features promote "through PRs to `dev` and then `main`"; #661's release-blocker audit checks `feature → dev`. The project owner's git conventions (24 November) set the same flow and add: branch from the latest `feature`, and open every pull request against `feature`.
- **Practice:** the last three releases went straight from `feature` to `main` (#694 v2.3.0, #699, #709). #708 promoted `feature` to `dev` on 30 November, and #712 (`dev → main`) was closed without merging.
- **State on 2026-12-03:** `feature` has 24 commits that `dev` lacks, and `dev` has 2 that `feature` lacks. `main` has 3 commits that `dev` lacks (the direct `feature → main` merges), and `dev` has 2 that `main` lacks.
- **Contradiction in CONTRIBUTING.md:** it also says to create `fix/*` branches from `dev` and target `dev`, then sync `dev` back into `feature`. The owner's conventions say to branch from `feature` and target `feature`.

## Decision

1. **Every release goes `feature → dev → main`.** A release is two pull requests: `feature` into `dev`, then, once `dev`'s CI is green, `dev` into `main`. Nothing merges into `main` from any other branch.
2. **All work targets `feature`.** Temporary branches (`fix/*`, the only names the branch policy allows besides the three permanent branches) start from the latest `feature`, and their pull requests target `feature`. Nothing is pushed directly to `dev` or `main`.
3. **Hotfixes follow the same path.** A production fix lands on `feature` first and is promoted through `dev`. A faster path, if one is ever needed, gets its own ADR.
4. **The next release reconciles the branches by merging.** Its `feature → dev` pull request brings `dev` up to date (the content of `main`'s direct merges is already on `feature`), and its `dev → main` pull request merges the rest. No branch is reset or force-pushed.

## Consequences

- `docs/CONTRIBUTING.md` §3 changes to match (branch from `feature`, target `feature`, promote through `dev`). `README.md` and `docs/dependency-update-policy.md` already match.
- Each release costs one extra pull request and one extra CI run on `dev`; `dev` becomes the staging line it was meant to be.
- #661's `feature → dev` audit applies to every release again.
- Dependabot security updates may still target `main` (the default branch), as `docs/dependency-update-policy.md` allows; they are then merged back into `feature` before the next promotion so the flow stays linear.

## Alternatives Considered

| Option           | Description                         | Reason Rejected                                                            |
| ---------------- | ----------------------------------- | -------------------------------------------------------------------------- |
| `feature → main` | Match recent practice, retire `dev` | Contradicts the owner's conventions and #661, and removes the staging line |

## References

- `.github/workflows/branch-policy.yml` (allowed branches: `main`, `dev`, `feature`, `fix/*`)
- MVP plan, section 6 (D4)

## Status Log

| Version | Date       | Change        | Author                     |
| ------- | ---------- | ------------- | -------------------------- |
| v1.0    | 2026-12-03 | Accepted (D4) | FitVibe team (with Claude) |
