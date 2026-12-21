# ADR-055: Shared building blocks for repeated UI and query logic

**Date:** 2026-12-05
**Status:** Accepted
**Author:** FitVibe team (drafted with Claude)
**Cross-References:** ADR-052 (reusable workouts), ADR-053 (nods and the Billboard), NFR-006 (internationalization), Issue #302 (hardcoding and reuse audit), skill `fitvibe-reuse-no-hardcoding`, `tests/qa/audit-maintainability.mjs`, `tests/backend/contract/frontend-limits.contract.test.ts`, `tests/backend/contract/openapi.contract.test.ts`

---

## Context

A review of `dev` against `main` (MVP steps 4 and 5: reusable workouts, nods, the Billboard and copying from the feed) found that every automated reuse gate passed, but a manual read found the same logic written more than once:

| #   | Repeated logic                                                                                                  | Copies before this ADR                                                                                                                                                                                                      |
| --- | --------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | The workout-name bounds check (2–100 characters once trimmed)                                                   | `LibraryWorkouts.tsx` (rename) and `SessionDetail.tsx` (save as workout)                                                                                                                                                    |
| 2   | Previous and Next buttons for an offset-paged list                                                              | The Library's Exercises tab and its Workouts tab                                                                                                                                                                            |
| 3   | The labelled `datetime-local` start field of a form that puts a workout into the plan                           | `FeedWorkoutDialog` (copy), `LibraryWorkouts` (plan) and `SessionDetail` (reuse)                                                                                                                                            |
| 4   | A destructive confirmation built from `Modal` and a danger button, because `ConfirmDialog` had no pending state | The Workouts tab's remove dialog and the Exercises tab's archive dialog. The archive dialog also dropped failures: `void archive()` had no `catch`, so a failed archive showed nothing                                      |
| 5   | Muted supporting text re-declared in page CSS instead of `.typography-supporting` and `.text-muted`             | `.home-feed-card__nods` and `.home-feed-card__comments`                                                                                                                                                                     |
| 6   | "No block in either direction between viewer and owner" as raw `NOT EXISTS` subqueries                          | Five: `feed.discovery.repository.ts` (×2), `feed.billboard.repository.ts`, `feed.interactions.repository.ts` (bookmarks) and `workouts.repository.ts`. "Owner account is active" was copied twice as well                   |
| 7   | Reading the signed-in user and answering 401                                                                    | Five local helpers (points, progress, vibeforms, plans, two-factor) beside the shared `requireUser`, with three different 401 bodies: `{ error: "Unauthorized" }`, `code: "UNAUTHENTICATED"`, and `code: "E.AUTH.REQUIRED"` |
| 8   | Frontend limits described as "the server enforces the same" with no test pinning them                           | The comment, report-reason, comment-page and Billboard limits in `TRAINING_DATA_CONFIG`. The comment page limits were bare `50` and `200` in `feed.controller.ts`                                                           |

Copies drift. For example, if a block rule changed in one feed query but not in the Billboard query, a blocked athlete could still see the blocker on Home. The repo's rule (skill `fitvibe-reuse-no-hardcoding`) is that when two surfaces need the same logic, it moves into one shared module and both point at it.

## Decision

Each repeated piece gets one owner. New code that needs the same behaviour uses the owner and doesn't re-implement it.

### Frontend

1. **`isValidWorkoutName(name)`** in `lib/workouts/workoutName.ts` is the one workout-name check. It reads the bounds from `TRAINING_DATA_CONFIG`, which `frontend-limits.contract.test.ts` pins to `WORKOUT_NAME_LIMITS`.
2. **`Pager`** (`components/composites/Pager.tsx`) is the Previous and Next control for offset-paged lists. Its labels are shared keys, `actions.previous` and `actions.next`, which replace `librarySurface.actions.previous` and `.next` in all five languages. Its layout is `[data-component="pager"]`, which was `library-pagination`.
3. **`PlannedStartField`** (`components/composites/PlannedStartField.tsx`) is the start-time field of every "put this workout into the plan" form. The value is read with the existing `plannedStartFromInput`. Each form keeps its own description, buttons and errors, because those really differ (copy, plan and reuse do different things).
4. **`ConfirmDialog` gains `isConfirming` and `error`.** While the action runs, the confirm button shows progress, and Cancel, Escape and a second confirm are blocked. A failure shows under the message and the dialog stays open. Both Library dialogs use it, and the archive dialog now reports failures (new key `librarySurface.archive.error`, in all five languages). This also gives both dialogs the Cancel button and warning icon that every other confirmation in the app already has.
5. **Supporting text uses the utilities.** The nod count and comment count use `.typography-supporting .text-muted`. `.home-feed-card__comments` is removed. The icon-and-text layout is one rule shared by `.vibe-metric-label` and `.home-feed-card__nods`.

### Backend

6. **`modules/common/visibility.query.ts`** owns the visibility filters:
   - `whereNoBlockBetween(query, viewerId, ownerColumn)` is a single `NOT EXISTS` over `user_blocks` covering both directions. It returns the same rows as the two subqueries it replaces.
   - `whereActiveAccount(query, usersTable)` checks `status = 'active' AND deleted_at IS NULL`.
   - All five block filters and both active-account filters now call these.
   - The rest of each query (visibility levels, follower rules, completion) stays in the repository that owns it, because those rules differ between the feed, the Billboard and workouts.
7. **One way to read the signed-in user, one 401 body.** `utils/http.ts` exports:
   - `requireUser(req, res)` for handlers that return early;
   - `requireUserId(req)` for handlers that throw.

   Both use the same extraction and the same `UNAUTHENTICATED_STATUS` / `_CODE` / `_MESSAGE` constants. Every handler-level 401 is therefore the error handler's envelope:

   ```json
   { "error": { "code": "E.UNAUTHENTICATED", "message": "UNAUTHENTICATED", "requestId": "…" } }
   ```

   This matches what feed handlers already send (via `HttpError`). The five local helpers are deleted.

8. **Limits are named and pinned.**
   - `FEED_COMMENT_PAGE_DEFAULT_LIMIT` and `FEED_COMMENT_PAGE_MAX_LIMIT` replace the bare comment page numbers.
   - `frontend-limits.contract.test.ts` pins the frontend's comment, report-reason, comment-page and Billboard limits to the feed constants.
   - `openapi.contract.test.ts` also pins the documented default page size for `/workouts` to `WORKOUT_LIST_DEFAULT_LIMIT`.

## Consequences

**Positive**

- A visibility or block rule changes in one function and is covered by one SQL-level unit test (`visibility.query.test.ts`) plus the existing integration tests.
- Clients get one 401 shape from every module.
- New list screens get paging, and new planning forms get the start field, by import, with labels already translated.
- Destructive confirmations behave the same everywhere, and failures are no longer silent.
- The maintainability baseline drops by two findings (magic numbers in `feed.controller.ts`).

**Negative and trade-offs**

- **The 401 body changes for progress, points, vibeforms, plans and two-factor.**
  - Progress used to return `{ "error": "Unauthorized" }`.
  - Points and vibeforms used `code: "UNAUTHENTICATED"`.
  - Plans used `code: "E.AUTH.REQUIRED"`.

  In practice `requireAccessToken` answers missing or invalid tokens before any handler runs, so these handler-level 401s are a defensive path. No frontend code or test depends on the old bodies.

- **Both Library confirmations now show a Cancel button and a warning icon.** That's a small visual change, but it matches the rest of the app.
- **Translations moved:** `librarySurface.actions.previous` and `.next` became `actions.previous` and `.next`. Any external copy of the keys, such as a future database overlay (ADR-047), must follow.
- **Not in scope:** feed handlers still contain about twenty inline `throw new HttpError(401, "E.UNAUTHENTICATED", …)` checks. They already send the same envelope. Moving them to `requireUserId` is a mechanical follow-up and is left out to keep this change reviewable.

## Alternatives Considered

| Option                                             | Description                                                          | Reason Rejected                                                                                                                                             |
| -------------------------------------------------- | -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| One "plan this workout" form component             | Share the whole copy / plan / reuse form, not only the field         | The three forms differ in description, actions (nod, bookmark, report sit beside copy) and error handling; a shared form would need many switches           |
| Keep `Modal` for the Library dialogs               | Leave the hand-built dialogs, which match each other                 | Two copies of a confirmation the app already has; the archive dialog's silent failure would remain                                                          |
| A database view for "visible performance"          | Put the visibility rules in SQL                                      | The feed, Billboard and workouts differ in visibility levels and followers; a view would need parameters Postgres views lack, and moves logic out of review |
| Keep `{ error: "Unauthorized" }` as the shared 401 | Pick the body the shared helper already sent                         | It is the only shape that doesn't match the error handler, so clients would still see two formats                                                           |
| Throwing helper only                               | Replace every `requireUser(req, res)` call with `requireUserId(req)` | Changes control flow in about thirty handlers and their tests for no behaviour gain; both styles now share one implementation                               |

## References

- ADR-052, ADR-053
- Skill `fitvibe-reuse-no-hardcoding` (reuse first, no hard-coding)
- `docs/2.Technical_Design_Document/HARDCODING_REUSE_AUDIT_2026-09-27.md` (#302)
- Branch `fix/reuse-consolidation`

---

## Status Log

| Version | Date       | Change                                                            | Author                             |
| ------- | ---------- | ----------------------------------------------------------------- | ---------------------------------- |
| v1.0    | 2026-12-05 | Initial draft                                                     | FitVibe team (drafted with Claude) |
| v1.1    | 2026-12-06 | Accepted as implemented in PR #745 (decision D10 in the MVP plan) | FitVibe team (with Claude)         |
