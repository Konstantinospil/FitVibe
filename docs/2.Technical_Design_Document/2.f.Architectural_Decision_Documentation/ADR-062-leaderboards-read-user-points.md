# ADR-062: Leaderboards read `user_points`, not `mv_leaderboard`

**Date:** 2026-12-22
**Status:** Accepted (2026-12-25)
**Author:** FitVibe team (drafted with Claude)
**Cross-References:** ADR-008 (materialized views), ADR-048 (opt-in leaderboards), ADR-055 (visibility filters), US-3.9, Issue #366, MVP plan decision D8

---

## Context

`GET /feed/leaderboard` read `mv_leaderboard`, which is created `WITH NO DATA` and never refreshed, so it failed on a real database. ADR-048 requires the opt-in and the exclusions to apply when the board is read.

## Decision

1. The board sums `user_points` for the current calendar week or month (UTC) when it is read.
2. It lists active accounts that opted in and have no block with the viewer, plus the viewer. `friends` narrows the others to athletes the viewer follows.
3. Equal points share a rank. The response returns the viewer's own place separately, even beyond the limit.
4. The board lives on the Dashboard.
5. Following respects "Allow followers" (403 `E.FEED.FOLLOW_NOT_ALLOWED`) and blocks (403). Following yourself is 422, as US-3.5-AC01 says; it was 400.

## Consequences

- A settings change shows on the next request, and no refresh job is needed.
- `mv_leaderboard` now has no reader. Dropping it, and the rest of D8 (`#105`, `#106`), stays open.
- The query scans one period's points. For a private group on one server that is small; a larger installation would need an index on `awarded_at` or a refreshed view.
