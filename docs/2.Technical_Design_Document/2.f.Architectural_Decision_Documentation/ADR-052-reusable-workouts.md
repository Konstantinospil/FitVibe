# ADR-052: Reusable workouts are an identity over a session

**Date:** 2026-12-03
**Status:** Superseded by [ADR-082](./ADR-082-four-training-levels-with-versions.md) (2026-12-30). It describes the app until US-4.10 is built
**Author:** FitVibe team (drafted with Claude)
**Cross-References:** FR-004 (Planner, SILVER), E4, ADR-042 (set prescription and performed work), ADR-046 (interval and circuit blocks), ADR-048 (Share and clone scope), ADR-053 (nods), TDD §6.3.4.2, Issues #383, #361, #289, #338, `apps/backend/src/modules/sessions/sessions.clone.service.ts`

---

## Context

Athletes reuse workouts all the time, but FitVibe has no reusable workout entity. Sessions are the only workout records, and every reuse copies one session into a new one:

- **Reuse** on the session page and **Copy into my plan** from Home's feed both call `cloneOne`, which copies the exercises, the planned sets (ADR-042) and the blocks (ADR-046), but never what was actually done when the source belongs to someone else. A copy of another athlete's session records `sessions.source_session_id`.
- **Plan activation** copies a plan's first-week sessions into each later week (`activateUserPlan`).
- The **Library** page lists exercises only.

Several documents assume more than exists:

- TDD §6.3.4.2 describes `workout_templates` with separate `template_exercises`, `template_muscle_groups` and `template_ratings` tables, and `sessions.template_id`. None of it was built.
- #361 says `workout_templates` and `sessions.template_id` already exist. They don't.
- #383 asks for a reusable workout library that distinguishes the athlete's own workouts from public ones, and says not to create a parallel workout-template persistence model.

A parallel model would also be weaker than what sessions already hold: the TDD's `template_exercises` stores targets as text (`"8-12"`, `"90s"`), while sessions store typed planned values per set and blocks with rounds, work and rest.

Nods no longer need templates (ADR-053), so this ADR is only about reuse.

## Decision

### 1. A workout is a named pointer to a session's planned structure

A new `workout_templates` table gives a workout its identity. Its structure is the **planned** structure of one session, its source session: the exercises, each set's planned values and the blocks, exactly what `cloneOne` copies without actuals. There is no second copy of exercises, sets or blocks.

| Column              | Type        | Notes                                                         |
| ------------------- | ----------- | ------------------------------------------------------------- |
| `id`                | uuid        | Primary key, `gen_random_uuid()`                              |
| `owner_id`          | uuid        | `users.id`, `ON DELETE CASCADE`                               |
| `source_session_id` | uuid        | `sessions.id`, `ON DELETE CASCADE`; must belong to `owner_id` |
| `name`              | text        | Required, trimmed, length limited by a shared config constant |
| `visibility`        | text        | `private` (default) or `public`; check constraint             |
| `created_at`        | timestamptz | Default `now()`                                               |
| `updated_at`        | timestamptz | Default `now()`                                               |
| `archived_at`       | timestamptz | Set when removed from the Library                             |

- At most one active workout per source session: a partial unique index on `source_session_id` where `archived_at IS NULL`.
- Indexes on `(owner_id, archived_at)` and `(visibility, created_at)` for the two Library lists.
- `sessions.template_id` (nullable, `workout_templates.id`, `ON DELETE SET NULL`) records which workout a session was planned from.

### 2. Workouts are saved on purpose

- **Save as workout** on the session page turns one of the athlete's own sessions into a workout. The session needs at least one exercise; its status doesn't matter, because only the planned structure is used. The name defaults to the session title. Saving again returns the existing workout (idempotent).
- Sharing a session to the feed doesn't create a workout. Copying from the feed works as today.

### 3. The workout follows its source session

- Editing the source session's exercises changes the workout. A completed session must be corrected (ADR-073) or reopened before its exercises can change (`409 E.SESSION.REOPEN_REQUIRED`), so a workout saved from a completed session changes only if its owner reopens and corrects that session.
- Training the source session doesn't change the workout: exercises and sets added after it was saved (`source = added`, `created_at` later than the workout's) are left out, and skipped sets are planned work again. Work added before saving is part of it. Editing the exercises keeps the date of the first ones, so the workout still follows such edits (2026-12-24, #365).
- Deleting the source session archives its workout in the same transaction; the session page says so before deleting.
- Removing a workout from the Library archives it and leaves the session untouched.

### 4. Private by default; public workouts are visible to everyone signed in

- A private workout is visible only to its owner.
- A public workout shows its name, its owner's alias and display name, and its planned structure. It never shows what the owner actually did, their notes, photo or results, and it doesn't make the source session public.
- Public lists leave out workouts whose owner isn't active or has been blocked by the viewer (or has blocked them), and workouts whose source session is deleted.

### 5. Planning and starting from a workout reuse the session copy

- **Plan** creates a planned session at a chosen time through `cloneOne`, with no actuals, and sets `template_id`. For someone else's workout it also records `source_session_id`, so the creator's name shows on the copy (ADR-048).
- **Start** plans the workout now and opens the live workout (`/start/:id`, ADR-043).
- Overlap rules, plan progress and the session summary refresh behave as for any copy.

### 6. The Library gets a Workouts tab

Library shows **Exercises** (today's page) and **Workouts**. The Workouts tab has two lists, **Mine** and **Public**, newest first, paged. Each card shows the name, the owner (on Public), the planned length, the number of exercises and the Vibes it trains, with **Plan** and **Start**. The owner can also rename it, switch it between private and public, and remove it.

### 7. Not in the MVP

Favourites, duration and intensity filters, sorting options (#338), ratings and muscle-group tags (TDD) go to the parking lot.

## Consequences

- **Database:** one migration adds `workout_templates` and `sessions.template_id`. No backfill; no existing row changes.
- **Backend:** a `workouts` module under `/api/v1/workouts`:
  - `POST /` (from a session; idempotent per ADR-007);
  - `GET /?scope=mine|public` (paged cards);
  - `GET /:id` (card plus planned structure);
  - `PATCH /:id` (name, visibility; owner only);
  - `DELETE /:id` (archive; owner only);
  - `POST /:id/plan` (planned time; returns the new session).

  Each route has a rate limit and zod validation. Session deletion archives the workout. The OpenAPI spec covers every route.

- **Frontend:** the Library tabs and Workouts list, the Plan dialog (date and time, with the existing overlap error), Start, the owner actions, and Save as workout on the session page. All text in the five languages; limits and page sizes from shared config.
- **Data export and deletion:** the athlete's workouts are part of the export; account deletion removes them with the user (cascade).
- **Requirements:** a new story under E4 (FR-004), "Reusable workouts", with acceptance criteria for saving, the two lists and their privacy rules, planning and starting, and archiving. It is written before the build. TDD §6.3.4.2 is replaced with this model (done with this ADR).
- **Tests:** migration and constraints; service rules (ownership, one active workout per session, private never listed publicly, blocked and inactive owners hidden, deleted source archives); API integration; Library and session page component tests; one E2E path: save as workout → Library → Plan → the session appears in the Calendar; axe on the Library tabs.
- **#361:** its claim that `workout_templates` and `sessions.template_id` exist is wrong, and nods no longer use templates (ADR-053).

## Alternatives Considered

| Option                          | Description                                                                            | Reason Rejected                                                                                                                            |
| ------------------------------- | -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Full template model             | `workout_templates` with its own exercises, sets and blocks (the TDD design, extended) | A parallel copy of the ADR-042/046 structure that #383 rules out; every change to sets or blocks would need doing twice                    |
| Template as a kind of session   | An undated `sessions` row marked as a template                                         | Every calendar, progress, export, scoring and overlap query would have to exclude it; one missed filter leaks templates into training data |
| Create a workout on every share | Sharing to the feed saves the workout too                                              | Fills the Library with one-off sessions; saving on purpose keeps it meaningful                                                             |

## References

- `apps/backend/src/modules/sessions/sessions.clone.service.ts` (`cloneOne`)
- `apps/backend/src/modules/plans/plans.activation.service.ts`
- `apps/frontend/src/pages/Library.tsx`, `apps/frontend/src/pages/SessionDetail.tsx` (Reuse)

## Status Log

| Version | Date       | Change   | Author                     |
| ------- | ---------- | -------- | -------------------------- |
| v1.0    | 2026-12-03 | Accepted | FitVibe team (with Claude) |
