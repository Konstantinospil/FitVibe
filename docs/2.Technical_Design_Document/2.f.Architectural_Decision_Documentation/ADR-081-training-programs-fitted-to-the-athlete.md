# ADR-081: Training Plans Are Programs Fitted to the Athlete

**Date:** 2026-12-30
**Status:** Accepted (2026-12-30, by the product owner); §1, §4, §6 and §8 amended the same day by [ADR-082](./ADR-082-four-training-levels-with-versions.md)
**Author:** FitVibe team (drafted with Claude)
**Cross-References:** FR-004 (Planner), FR-012 (Coach units), US-4.1, US-4.2, US-4.5, ADR-007 (idempotency), ADR-042 (set prescription), ADR-046 (blocks), ADR-048 (share and clone scope), ADR-052 (reusable workouts), TDD §4.4, US-4.7, US-4.8, US-4.9, Issues #85, #821

---

> **Amended by [ADR-082](./ADR-082-four-training-levels-with-versions.md):** programs hold their own sessions, built from workouts with versions, instead of workouts with a load factor. Sessions have a day, weeks can differ, and build-up and taper are optional. The weekly load change replaces the load limit in §6, and the fitting function in ADR-082 replaces the appendix. The screens and rules are in the [Program planner](../../7.Features/program-planner.md) feature document.

## Context

Today a plan is a name, two dates and a number of sessions per week. To use it, the athlete plans exactly that many sessions by hand in the first week and presses **Activate**, which copies them into every later week (`activateUserPlan`).

- The rule is hidden: activating a plan without first-week sessions fails with only "Could not activate the training plan."
- Every week is the same, so a plan can't progress, build up or taper.
- The TDD (§4.4.3) describes plans that contain their sessions (`template_sessions`). That was never built, and no decision records why.

## Decision

Points marked **(owner)** come from the product owner. The others were proposed in the draft; the product owner accepted the whole decision on 30 December 2026. The weekly load limit (§6) is still open.

### 1. A program is the recipe, a plan is one athlete's copy (owner)

- A **program** describes the training without dates: "Marathon".
- A **variant** is one version of it: 12 weeks × 3 sessions, 12 × 4, 14 weeks, 16 weeks.
- A **plan** is what one athlete gets after starting a variant: dated sessions in the calendar, and progress.
- **Start** replaces **Activate**. The first-week rule is removed.

### 2. Four types (owner)

| Type        | Example        | What moves it forward                                               |
| ----------- | -------------- | ------------------------------------------------------------------- |
| `duration`  | Marathon       | The week. Weeks belong to phases: build-up, strengthening, tapering |
| `rotation`  | Strong 5x5     | The completed session. Sessions alternate (A, B) and get harder     |
| `repeating` | Daily mobility | Nothing. The same sessions daily or weekly                          |
| `custom`    | Triathlon      | The athlete, who plans every session                                |

A `custom` plan has no program behind it. Sessions are added to it directly, on any date in the plan.

### 3. Everyone can create programs (owner)

- Any athlete can create, edit and archive programs. A program is **private by default** and can be made public.
- A public program shows its structure and the planned structure of its workouts, even if those workouts are private. It never shows results, notes or photos (as ADR-052 §4).
- Blocked and inactive owners are hidden, as in ADR-052.
- Editing a program doesn't change plans already started from it.
- Assigning a program to someone else stays with the coach features (FR-012).

### 4. A program's sessions are workouts

A program session points to a workout (`workout_templates`, ADR-052) and adds a load factor. "Easy run" is stored once and used at 0.8 in week 1 and 1.2 in week 9. There is no second model for exercises, sets or blocks.

A workout used by an active program can't be archived, and its source session can't be deleted, until it is removed from the program (`409 E.WORKOUT.IN_USE`).

### 5. Starting a plan

1. The athlete chooses the start date, end date, training days and usual time.
2. The app suggests a variant and a starting load from the training history (owner). The past 12 months decide the variant; the past 8 weeks decide the starting load, so a break in training isn't hidden by a good year. Without enough history the app asks for the current level.
3. The app fits the weeks into the dates (§6) and shows a **preview**.
4. The athlete confirms, and all sessions are created in one transaction.

If a session overlaps an existing one, the preview marks it and the athlete moves or skips it. Overlaps never fail the start with a general error.

### 6. Fitting a `duration` program

Weeks are counted back from the end date, so the plan ends on race day. Days left over at the start stay free. `repeating` and `rotation` plans run until the end date and are not fitted. `custom` plans are never changed.

| Situation                              | What happens                                                                                       |
| -------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Exact fit                              | Nothing changes                                                                                    |
| More time than needed (owner)          | Weeks from the middle are repeated, evenly spread. A repeated week keeps the same load             |
| Too long, up to double (owner)         | After the athlete agrees, weeks are removed, evenly spread                                         |
| Too long, more than double (owner)     | After the athlete agrees, weeks are cut from the end of the training, but **never from the taper** |
| Not even one week per phase plus taper | The program can't be started. The app offers a shorter variant or a later end date                 |

The message before shortening: _"The plan is too long for the planned duration. Do you want to continue? If you say yes, the plan will be shortened."_ The preview lists the removed weeks. When more than half is cut, it also says that the original goal is unlikely to be reached.

Always kept: the first week, the taper, and at least one week of each phase. "Middle" means every week except the first and the taper.

Example, 14 weeks (6 build-up, 6 strengthening, 2 tapering):

| Weeks available | Program weeks trained                              |
| --------------- | -------------------------------------------------- |
| 16              | 1 2 3 4 **4** 5 6 7 8 9 10 **10** 11 12 13 14      |
| 14              | 1 to 14                                            |
| 10              | 1 2 4 6 7 9 11 12 13 14 (without 3, 5, 8, 10)      |
| 7               | 1 4 6 9 12 13 14                                   |
| 6               | 1 2 3 7 13 14 (more than double: cut from the end) |
| 3               | Not possible                                       |

After weeks are removed, the load is recalculated: a week may not exceed the highest load of the three weeks before it by more than a set percentage. The percentage is a configured value. **10% is only a starting point and needs a coach's review.**

### 7. Missed sessions

- `duration`, `repeating`: the session stays missed. Later sessions don't move.
- `rotation`: the session moves to the next training day, and the load rises only after a completed session.

### 8. Data model

| Table              | Main columns                                                                                                        |
| ------------------ | ------------------------------------------------------------------------------------------------------------------- |
| `programs`         | `id`, `owner_id`, `name`, `description`, `type`, `visibility`, `created_at`, `updated_at`, `archived_at`            |
| `program_variants` | `id`, `program_id`, `name`, `sessions_per_week`, `min_weekly_load`, `load_metric`                                   |
| `program_phases`   | `id`, `variant_id`, `kind` (`build_up`, `strengthening`, `tapering`), `order_index`, `weeks`                        |
| `program_sessions` | `id`, `variant_id`, `week_number` (null for `rotation`), `order_index`, `template_id`, `load_factor`, `progression` |

`plans` gains `variant_id` (null for `custom`), `type`, `training_days` and `week_map` (the program week trained in each calendar week). `sessions` gains `program_session_id`.

Built so far (2.6.1, #821), and to be changed to ADR-082 before it is merged: the four tables and the API of `duration` programs. `min_weekly_load` and `load_metric` come with US-4.8, which reads them, and `progression` with US-4.9. The training rules and their bounds are in `apps/backend/src/modules/programs/`; every week of a variant has the same number of sessions, and a program uses only its owner's workouts.

### 9. Build order

1. `duration` programs (owner), with `custom` plans, which mostly exist already.
2. `rotation`.
3. `repeating`.

## Consequences

- **Removed:** `POST /plans/:id/activate`, the first-week rule and `buildWeeklyOccurrences`' template checks. The time zone and daylight-saving handling is kept.
- **New API:** CRUD under `/api/v1/programs`; `POST /api/v1/programs/:id/preview`; `POST /api/v1/programs/:id/start` (idempotent, ADR-007).
- **Existing plans** become `custom`. Their sessions and progress don't change.
- **Frontend:** a Programs tab in the Library, a program editor and a start dialog with preview. Text in all five languages.
- **Data export and deletion** cover programs.
- **Requirements:** FR-004 is updated with this ADR. US-4.7 (programs), US-4.8 (start and fit) and US-4.9 (rotation and repeating) are written with this ADR. US-4.2 becomes Superseded when Activate is removed.
- **Cost:** the program editor is the largest part. Entering 14 different weeks on a phone needs its own design first.
- **Tests:** the fitting rule is a pure function, tested over many phase lengths and durations; plus integration tests for starting and overlaps, and one E2E path from program to calendar.

## Alternatives Considered

| Option                                    | Reason Rejected                                                                |
| ----------------------------------------- | ------------------------------------------------------------------------------ |
| Keep Activate, with better error messages | Explains the first-week rule but keeps it, and every week stays the same       |
| Plan as a container with "repeat weekly"  | Simple, but has no progression, no phases and no fitting. Survives as `custom` |
| More time than needed: start later        | Rejected by the product owner: repeated weeks build a better foundation        |
| Far too long: cut the last weeks          | Removes the taper, so the athlete isn't rested on race day                     |
| Sessions stored inside programs           | A second copy of the exercise, set and block model, which ADR-052 rules out    |

## Appendix: the fitting rule

`phases` holds the weeks per phase with the taper last. The result is the program week to train in each calendar week, or `null` if the program can't fit.

```js
const spread = (weeks, k) =>
  Array.from({ length: k }, (_, i) => weeks[Math.floor(((i + 0.5) * weeks.length) / k)]);

/** phases: weeks per phase, taper last. Returns the program week to train in each calendar week. */
function fitWeeks(phases, available) {
  const total = phases.reduce((a, b) => a + b, 0);
  const taper = phases[phases.length - 1];
  const all = Array.from({ length: total }, (_, i) => i + 1);
  const beforeTaper = all.slice(0, total - taper);
  if (available < taper + phases.length - 1) return null; // cannot keep every phase

  if (available >= total) {
    const middle = beforeTaper.slice(1);
    const extra = available - total;
    if (extra > 0 && middle.length === 0) return null;
    const rounds = Math.floor(extra / middle.length || 0);
    const once = new Set(spread(middle, extra - rounds * middle.length));
    return all.flatMap((w) =>
      middle.includes(w) ? Array(1 + rounds + (once.has(w) ? 1 : 0)).fill(w) : [w],
    );
  }

  const cut = total - available;
  let end = 0;
  const phaseEnds = phases.map((n) => (end += n));
  const removable = beforeTaper.filter((w) => w !== 1 && !phaseEnds.includes(w));
  if (total <= 2 * available && cut <= removable.length) {
    const gone = new Set(spread(removable, cut));
    return all.filter((w) => !gone.has(w));
  }
  // Far too short: cut backwards from the taper, keeping the first week of each phase.
  const phaseStarts = phaseEnds.map((e, i) => e - phases[i] + 1);
  const gone = new Set(
    beforeTaper
      .filter((w) => !phaseStarts.includes(w))
      .reverse()
      .slice(0, cut),
  );
  return all.filter((w) => !gone.has(w));
}
```

## Status Log

| Version | Date       | Change   | Author                     |
| ------- | ---------- | -------- | -------------------------- |
| v1.0    | 2026-12-30 | Accepted | FitVibe team (with Claude) |
