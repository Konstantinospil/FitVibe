# ADR-053: Nods reward the athlete's performance

**Date:** 2026-12-03
**Status:** Accepted; §1 and §2 amended by [ADR-084](./ADR-084-library-nods-calendar-and-live-workout.md) (2026-12-30)
**Author:** FitVibe team (drafted with Claude)
**Cross-References:** FR-011 (Sharing & Community, SILVER), E3, US-3.3, ADR-048 (Share and clone scope), ADR-052 (reusable workouts), Issues #361, #273, #366, `apps/backend/src/db/migrations/202608310008_create_social.ts`, `apps/backend/src/modules/feed/`

---

> **Amended by [ADR-084](./ADR-084-library-nods-calendar-and-live-workout.md) (2026-12-30):** a nod is an acknowledgement and a bookmark in one. Exercises, workouts and programs in the Library can be nodded too, but only nods on shared performances count for the Billboard, so §3 is unchanged. Not built yet (US-3.12).

## Context

Nods replace likes as FitVibe's single appreciation action (decided 2026-11-26). Two earlier records said what a nod is attached to:

- #361 (2026-10-01): a nod belongs to the reusable workout (`workout_templates`), so every session of the same workout adds to one count; existing feed likes must not be reused.
- The MVP plan (2026-12-01) repeated that a nod is stored on the reusable workout.

On 2026-12-03 the product owner reversed this: **a nod rewards how the athlete did the workout, not the workout itself.** Whoever did it collects the nod. If a very athletic athlete and a beginner do the same workout, they did different things, and each performance is nodded on its own.

What exists today:

- `feed_likes`: primary key `(feed_item_id, user_id)`, `created_at`, both foreign keys `ON DELETE CASCADE`, indexed on `(feed_item_id, created_at)`. Routes `POST` and `DELETE /api/v1/feed/item/:feedItemId/like`. Likes are in the data export and removed on account deletion.
- A feed item belongs to one completed session. Publishing upserts on `session_id`, and stopping sharing only sets `feed_items.deleted_at`, so likes survive when an athlete stops sharing.
- Home's centre column shows "Trending workouts"; the Billboard isn't built.

## Decision

### 1. A nod is appreciation of one shared performance

- A nod is given to a completed session that its owner shared to the feed, and it is credited to that owner.
- One nod per athlete per performance. Giving it again changes nothing; it can be taken back.
- Athletes can't nod their own performances (`422`).
- A nod can only be given to a performance the athlete can currently see in the feed (public, or followers-only for followers; not blocked either way).
- Nods are never reset or deleted by time. The monthly Billboard and any later history read the retained records.

### 2. The existing likes become nods

- The `feed_likes` table is renamed to `feed_nods` in a migration; existing rows are kept as nods. Its shape already fits: one row per athlete and shared performance, timestamped, removed with the user or the session.
- The routes become `POST` and `DELETE /api/v1/feed/item/:feedItemId/nod`; the `like` routes are removed (no client uses them outside FitVibe). Responses and feed cards say `nods` instead of `likes`.
- `feed_nods` stays apart from workouts: reusable workouts (ADR-052) carry no nod count.

### 3. The monthly Billboard: top performances and the athlete of the month

The Billboard replaces "Trending workouts" in Home's centre column. It reads nods given in the current calendar month, in UTC: `created_at >= first day of the month` and `< first day of the next month`.

- **Top performances:** shared performances ranked by the nods they received this month. Each card shows the athlete, the workout's title, its nods this month, and Details (copy, bookmark, comment, report; PR #714).
- **Athlete of the month:** the athlete whose shared performances received the most nods this month, with that total.
- **Eligible:** only performances that are currently shared **publicly** (not followers-only), not deleted, whose owner is active, and not blocked between the viewer and the owner. Nods on a performance that later stops being public don't count while it isn't public.
- **Ties:** more nods first; then whichever reached its count first (the earlier latest nod this month); then the identifier, so the order is stable.
- **Size:** the number of performances shown comes from shared config.

The athlete of the month needs no leaderboard opt-in (ADR-048). It counts only nods on performances the athlete chose to share publicly, so it shows nothing they haven't made public.

## Consequences

- **Database:** a migration renames `feed_likes` to `feed_nods` (and its index), and adds an index on `created_at` for the monthly query.
- **Backend:** nod and un-nod handlers with the self-nod and visibility rules; `GET /api/v1/feed/billboard` returning the top performances and the athlete of the month; the feed's popularity sort, export (`feed_nods`), account deletion and integrity check updated; rate limits renamed. OpenAPI updated.
- **Frontend:** a Nod button and count on feed cards and in the Details dialog, with the nod mark from #273 and an accessible label; the Billboard in Home's centre column, with empty, loading and error states. All five languages.
- **Requirements:** FR-011's Likes section becomes Nods (done with this ADR). US-3.3 and its likes criteria are rewritten as nods with the implementation.
- **Tests:** one nod per athlete, idempotent, removable; no self-nods; no nods on what the athlete can't see; the monthly window at its boundaries; eligibility (followers-only, unshared, inactive owner, blocked); tie order; UI states; E2E: nod a shared performance and see it on the Billboard.
- **ADR-048:** step 5's order changes. Workout templates no longer come before nods; nods and the Billboard can be built first.
- **#361:** its decisions 1 and 2 (nods on workout templates, never reusing feed likes) are superseded; decisions 3–7 (monthly window, retained history, public-only eligibility, Home placement, real data) still apply.

## Alternatives Considered

| Option                             | Description                                                         | Reason Rejected                                                                                                                           |
| ---------------------------------- | ------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Nods on the workout (#361)         | Nods on `workout_templates`, shared by every session of the workout | The owner wants nods to reward the performance; the same workout done differently earns different nods                                    |
| A new `session_nods` table         | Store nods by session instead of feed item                          | Feed items are one per session and survive unsharing, so `feed_likes` already behaves this way; a new table would only move the same data |
| Top athletes only on the Billboard | Rank athletes by monthly nods                                       | The owner chose both performances and the athlete of the month                                                                            |

## References

- `apps/backend/src/modules/feed/feed.interactions.repository.ts` (`upsertFeedLike`, `deleteFeedLike`, `getFeedItemStats`)
- `apps/backend/src/modules/feed/feed.publication.repository.ts` (one feed item per session; `retireSessionFeedItem`)
- `apps/frontend/src/pages/Home.tsx` (Trending workouts)

## Status Log

| Version | Date       | Change   | Author                     |
| ------- | ---------- | -------- | -------------------------- |
| v1.0    | 2026-12-03 | Accepted | FitVibe team (with Claude) |
