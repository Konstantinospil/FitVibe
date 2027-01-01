# ADR-082: Exercise, Workout, Session and Program Are Four Levels with Versions

**Date:** 2026-12-30
**Status:** Accepted (2026-12-30, by the product owner)
**Author:** FitVibe team (drafted with Claude)
**Supersedes:** ADR-052 (Reusable workouts)
**Amends:** ADR-042 §9 (heart rate targets), ADR-081 §1, §4, §6 and §8
**Cross-References:** FR-004, FR-010, US-2.7, US-4.7, US-4.8, US-4.10, ADR-084 (Library and purge), ADR-004 (media), ADR-046 (blocks), ADR-048 (copies), Issue #821, [Program planner](../../7.Features/program-planner.md)

---

## Context

The program planner needs four levels: a program holds sessions, a session holds workouts, a workout holds exercises. Today there are two. A saved workout is a pointer to one whole calendar session (ADR-052), so:

- a session can't be built from several workouts, such as Mobility and Long bike;
- editing the calendar session changes the saved workout, and with it every program that uses it. The product owner decided that changes apply **only to new uses**.

ADR-052 rejected a second model for exercises and sets because no level needed one. The session builder now does.

## Decision

### 1. Four levels

| Level    | Holds                                                                              |
| -------- | ---------------------------------------------------------------------------------- |
| Exercise | Instructions, photos, videos                                                       |
| Workout  | Exercises in order with sets, targets and breaks; circuits and intervals (ADR-046) |
| Session  | Workouts in order and the break after each                                         |
| Program  | Sessions on the days of each week, phases and weekly load                          |

Exercises, workouts and programs are saved in the Library. Sessions aren't: a session is defined inside a program, or is a dated one in the calendar. To use a session from the calendar or the feed in a program, it is copied into the program (decided 2026-12-30).

### 2. Definitions have versions

- Saving a change to a workout creates a new version. Versions never change.
- A session points to workout versions. So a change to a workout reaches only new uses, or uses the owner moves to the new version.
- Session definitions need no versions, because they belong to one program. Changing one asks: only this day, which makes a copy, or every day in this program.
- Removing a definition from the Library hides it. Its versions stay while something uses them, so `409 E.WORKOUT.IN_USE` (ADR-081 §4) is dropped.
- Exercises aren't versioned: corrected instructions should reach everyone.
- A session copied from the feed keeps the creator's name (ADR-048) and doesn't depend on their account.

### 3. The calendar keeps its own copy

Planning copies the structure into the existing `sessions`, `session_exercises`, `exercise_sets` and `session_blocks`. A new `session_workouts` table groups the exercises by workout and holds the break after it. Live workouts, points and corrections keep working on these tables. Sessions without groups stay valid.

### 4. Targets

- Planned power (watts) and planned heart rate become targets, next to repetitions, weight, distance, time, effort and rest.
- Each exercise in a workout names what grows with the weekly load: distance, time, weight, repetitions or nothing.

### 5. Programs

- Sessions belong to a week and a day. A day can hold several, and weeks can differ.
- Build-up and taper are optional. All other weeks are main training (`strengthening` in ADR-081).
- Each week has a load change: 10% by default, one fixed value, or its own. The warning limit is 25%. Both are configured values.
- A recovery or taper week is a reduction from the last building week. The next building week continues from the last building week.
- When weeks are removed, the changes apply to the remaining weeks. Repeated weeks don't grow. This replaces the load limit in ADR-081 §6.

### 6. Data model

| Table                                                 | Main columns                                                                               |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `workouts`                                            | `owner_id`, `visibility`, `current_version_id`, `archived_at`                              |
| `workout_versions`                                    | `workout_id`, `version`, `name`, `description`                                             |
| `workout_exercises`, `workout_sets`, `workout_blocks` | The structure of a workout version, with the same typed targets as `exercise_sets`         |
| `program_session_definitions`                         | `program_id`, `name`, `description`, `creator_name` (for a copy from the feed)             |
| `program_session_workouts`                            | `definition_id`, `workout_version_id`, `order_index`, `rest_after_sec`                     |
| `session_workouts`                                    | `session_id`, `workout_version_id`, `name`, `description`, `order_index`, `rest_after_sec` |
| `program_weeks`                                       | `variant_id`, `week_number`, `kind` (building, recovery, taper, rest), `load_change_pct`   |
| `program_sessions`                                    | `variant_id`, `week_number`, `day`, `order_index`, `definition_id`                         |
| `exercise_media`                                      | `exercise_id`, `media_id`, `order_index`                                                   |

### 7. Existing data

Saved workouts aren't converted. FitVibe has no users yet, so the Library is emptied once ([ADR-084](./ADR-084-library-nods-calendar-and-live-workout.md) §3), and `workout_templates` is removed in the same step. Calendar sessions planned from a saved workout stay and lose their link to it.

The program tables of PR #822 aren't released. That PR is changed before it is merged, so no second migration is needed.

## Consequences

- Editing a finished or planned calendar session no longer changes a saved workout. "Save as workout" stays.
- Two models hold exercises and sets: definitions and calendar copies. They share one set of target columns, validation and limits, so that they can't drift apart.
- Definitions, versions and media are added to the data export and account deletion.
- Photos use the existing image upload. Videos need their own decision, because uploads are limited to 6 MB and can't be converted or streamed.
- FR-004, FR-010, the stories, the glossary and the TDD are updated with this ADR. US-4.10 builds the levels and US-2.7 the exercise photos.

## Alternatives Considered

| Option                                | Reason Rejected                                                                   |
| ------------------------------------- | --------------------------------------------------------------------------------- |
| Keep pointers to calendar sessions    | Changes reach every use, and a session can't hold several workouts                |
| Copy the whole content into every use | A 26-week program would hold the same session dozens of times, with no link to it |
| Save sessions in the Library too      | Rejected by the product owner: sessions are found in the calendar and the feed    |
| Changes reach every program           | Rejected by the product owner                                                     |
| Use circuits as the workout level     | A circuit repeats rounds and can't contain another circuit or stand alone         |

## Appendix: fitting with optional phases

This replaces the function in ADR-081. With both phases it gives the same result.

```js
const spread = (weeks, k) =>
  Array.from({ length: k }, (_, i) => weeks[Math.floor(((i + 0.5) * weeks.length) / k)]);

/** buildUp and taper are 0 when the program has no such phase. Returns program weeks, or null. */
function fitWeeks({ buildUp, main, taper }, available) {
  const training = buildUp + main;
  const total = training + taper;
  const all = Array.from({ length: total }, (_, i) => i + 1);
  const beforeTaper = all.slice(0, training);
  const starts = new Set([1, buildUp + 1]); // first week of each phase
  const ends = new Set([buildUp, training]); // last week of each phase
  if (available < starts.size + taper) return null;

  if (available >= total) {
    // The first week isn't repeated, unless it is the only one before the taper.
    const middle = training > 1 ? beforeTaper.slice(1) : beforeTaper;
    const extra = available - total;
    const rounds = Math.floor(extra / middle.length);
    const once = new Set(spread(middle, extra % middle.length));
    return all.flatMap((w) =>
      middle.includes(w) ? Array(1 + rounds + (once.has(w) ? 1 : 0)).fill(w) : [w],
    );
  }

  const cut = total - available;
  const removable = beforeTaper.filter((w) => w !== 1 && !ends.has(w));
  const gone =
    total <= 2 * available && cut <= removable.length
      ? new Set(spread(removable, cut))
      : new Set(beforeTaper.filter((w) => !starts.has(w)).slice(-cut)); // from the end
  return all.filter((w) => !gone.has(w));
}
```

## Status Log

| Version | Date       | Change   | Author                     |
| ------- | ---------- | -------- | -------------------------- |
| v1.0    | 2026-12-30 | Accepted | FitVibe team (with Claude) |
