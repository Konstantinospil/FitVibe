# ADR-048: MVP scope for Share and clone, and opt-in leaderboards

**Date:** 2026-12-03
**Status:** Accepted (order of work amended 2026-12-03 by ADR-052 and ADR-053)
**Author:** FitVibe team (drafted with Claude)
**Cross-References:** FR-011 (Sharing & Community, SILVER), E3, US-3.1–US-3.8, NFR-002 (Privacy, GOLD), FR-006 (Gamification), ADR-034 (points and levels), ADR-008 (materialized views), Issues #366, #361, #273, #383, #98, PR #714, MVP plan decision D1

---

## Context

Step 5 of the MVP's core loop is Share and clone. FR-011 is SILVER, so the release gate needs every part of it either Done or explicitly deferred with the decision recorded (`VNEXT_DELIVERY_ROADMAP.md`).

PR #714 (merged into `feature` on 2026-12-02) delivered the first slice: Home's feed cards open a dialog to copy a workout into the athlete's plan, bookmark it, comment on it or report it; the session page can share a completed workout to the feed or stop sharing it; copies record `sessions.source_session_id`.

The rest was open (D1):

1. **Workout templates (#383).** A nod is stored on the reusable workout (#361), but no `workout_templates` table exists.
2. **Nods and the monthly Billboard (#361, #273).** Nods replace likes as the single appreciation action (decided 2026-11-26). FR-011 and US-3.3 still describe likes.
3. **Follow UI (US-3.5).** `POST` and `DELETE /api/v1/feed/users/:alias/follow` exist; no page uses them.
4. **Leaderboards.** `GET /api/v1/feed/leaderboard` exists (points per `week` or `month`, `global` or `friends` scope, read from `mv_leaderboard`). The frontend has a client in `gamificationApi.ts` but no page. No requirement, story or acceptance criterion covers leaderboards: FR-006 lists "Should there be leaderboards?" as an open question.
5. **The creator's name on copies.** `source_session_id` is stored; the session page doesn't show who the original belongs to.
6. **E2E evidence.** No Playwright spec covers share → see on Home → copy, and nothing checks the admin report queue end to end.

Leaderboards raise a privacy problem. `mv_leaderboard` joins every user with points in the period and the query has no privacy filter, so the global board lists every active athlete, and the view doesn't exclude accounts scheduled for deletion. NFR-002 (GOLD) requires private-by-default settings.

## Decision

### 1. Everything in step 5 stays in the MVP

All six parts above are in scope. None is deferred, so FR-011 closes only when each is Done.

Order of work:

> **Amended 2026-12-03:** nods reward the athlete's performance and are stored on the shared session, not on a workout template ([ADR-053](./ADR-053-nods-reward-performances.md)). Templates no longer block nods; reusable workouts are specified in [ADR-052](./ADR-052-reusable-workouts.md). The items below keep their original wording.

1. Workout templates (#383), with their own ADR: data model, migration, API, and how a shared session maps to a template.
2. Nods and the monthly Billboard (#361, #273): one nod per user per workout, stored on the template; the Billboard ranks public workouts by nods in the current calendar month and replaces "Trending workouts" in Home's centre column; nod history is kept. FR-011 and US-3.3 change from likes to nods in the same change.
3. Follow UI (US-3.5).
4. Leaderboards (section 2).
5. The creator's name on copies.
6. E2E evidence.

### 2. Leaderboards are opt-in and off by default

- **Opt-in.** An athlete appears on any leaderboard, global or friends, only after turning on "Show me on leaderboards" in privacy settings. The setting is off by default, in line with NFR-002 and with the Vibeform visibility setting (#98).
- **Your own rank.** The viewer always sees their own rank and points, even when not opted in. That row is visible only to them.
- **Scopes.** `global`: every opted-in athlete. `friends`: the viewer and the opted-in athletes they follow.
- **Periods.** The current calendar `week` or `month`, as the API has today.
- **What is ranked.** Period points as ADR-034 defines them. Leaderboards never rank the Vibeform, Vibe balance or capability (ADR-041, FR-015).
- **Excluded.** Only accounts with `users.status = 'active'` and no `deleted_at` appear; pending, suspended and deleted accounts never do.
- **Takes effect at once.** Turning the setting off removes the athlete from every board on the next request, without waiting for a view refresh. The opt-in and the exclusions are therefore applied when the board is read, not inside `mv_leaderboard`.

## Consequences

- **Database:** a `users.show_on_leaderboard` boolean, `NOT NULL DEFAULT false`, next to the existing privacy columns (`default_visibility`, `allow_followers`, ...). Existing athletes start opted out.
- **The board doesn't work yet.** `mv_leaderboard` is created `WITH NO DATA`, and nothing calls `leaderboardJobsService.scheduleRefresh` or runs `db/scripts/refresh-materialized.ts`, so on a real database the view is never populated and `GET /feed/leaderboard` fails. The leaderboard work either schedules the refresh (with the retention sweep, ADR-050) or reads `user_points` directly. That choice goes with D8 (ADR-008's materialized views), since step 3 already stopped reading the progress views.
- **Backend:** `PrivacySettings` and `UpdatePrivacyDTO` gain `showOnLeaderboard`. `getLeaderboardRows` joins `users` to filter on `show_on_leaderboard` and the exclusions, and the service returns the viewer's own row separately. The OpenAPI spec documents the setting and the response.
- **Frontend:** a toggle in Settings' privacy section; a leaderboard view (placement decided with the Home and Dashboard work, #288); a follow button where athlete names appear; the creator's name on a copied session. All five languages.
- **Requirements:** FR-011 gains a Leaderboards section (done with this ADR). Leaderboard stories and acceptance criteria are written with the leaderboard implementation, under E3, before that work starts. FR-006's open question points here.
- **Data export:** the new setting is part of the athlete's privacy settings in the export.
- **Release gate:** FR-011 can't close until all six parts are Done; there are no deferrals to record for step 5.
- **Size:** this is the largest open block of the MVP, together with the Dashboard rebuild. If time becomes a problem, leaderboards and the Billboard are still the cheapest cuts, as recorded SILVER deferrals, and neither breaks the core loop.

## Alternatives Considered

| Option                               | Description                     | Reason Rejected                                                                    |
| ------------------------------------ | ------------------------------- | ---------------------------------------------------------------------------------- |
| Defer leaderboards and the Billboard | Record both as SILVER deferrals | The owner kept them in the MVP                                                     |
| Everyone with points on leaderboards | Keep today's behaviour          | Conflicts with NFR-002 private-by-default (GOLD)                                   |
| Friends board only                   | Drop the global board           | Loses the community-wide view; opt-in solves the privacy problem without losing it |
| Filter inside `mv_leaderboard`       | Add the opt-in to the view      | A setting change would wait for the next refresh                                   |

## References

- `apps/backend/src/modules/feed/feed.routes.ts`, `feed.discovery.service.ts`, `feed.leaderboard.repository.ts`
- `apps/backend/src/db/migrations/202608310012_create_views_and_helpers.ts` (`mv_leaderboard`)
- `apps/backend/src/modules/users/users.privacy.repository.ts`
- PR #714; MVP plan section 5 "Step 5"

## Status Log

| Version | Date       | Change                                                                             | Author                     |
| ------- | ---------- | ---------------------------------------------------------------------------------- | -------------------------- |
| v1.0    | 2026-12-03 | Accepted (D1, leaderboard visibility)                                              | FitVibe team (with Claude) |
| v1.1    | 2026-12-03 | Order of work amended: nods on performances (ADR-053), reusable workouts (ADR-052) | FitVibe team (with Claude) |
