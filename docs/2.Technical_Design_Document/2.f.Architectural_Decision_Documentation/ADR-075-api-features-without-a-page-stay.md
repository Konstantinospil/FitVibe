# ADR-075: API Features Without a Page Stay

**Date:** 2026-12-28
**Status:** Accepted (2026-12-28, by the product owner)
**Author:** FitVibe team (drafted with Claude)
**Cross-References:** #808 (A10), #341, #649, ADR-073, US-3.5-AC02

---

## Context

The audit of closed issues (#808) found API features that no page of the app uses. One of them, reopening a finished workout, led to ADR-073. For the others the choice was to remove them or to keep them.

## Decision

1. **They stay.** No page is required for them:
   - `/sessions/:id/reopen` and `/sessions/:id/recurrence`
   - `/users/me/contacts` and `/users/me/metrics`
   - `/plans/stats` and `/plans/:id/archive`
   - `/progress/plans` and `/progress/exercises`
   - `/feed/session/:id/publish`
   - `/legal/versions`
   - `/vibeforms/me/preferences`
2. **Following keeps both sets of routes,** `/users/:alias/…` and `/feed/users/:alias/…`. US-3.5-AC02 names the first; the app uses the second. Both follow the same rules.
3. **The opposite stays forbidden:** the app may not call a route that doesn't exist. `client-route-resolution.contract.test.ts` checks that, without exceptions.

## Consequences

- These routes are supported like any other: signing in, rate limits, tests and the API description apply to them.
- A change to following must cover both sets of routes.
- Later audits don't report these routes as unfinished work.

## Alternatives considered

| Option                                                  | Why not                              |
| ------------------------------------------------------- | ------------------------------------ |
| Remove all but recurring workouts and verified contacts | The product owner wants to keep them |
| Build a page for each                                   | Not needed for the MVP               |
