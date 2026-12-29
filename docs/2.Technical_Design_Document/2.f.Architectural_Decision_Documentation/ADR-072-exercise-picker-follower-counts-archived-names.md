# ADR-072: No Filters in the Exercise Picker, Follower Counts on the Dashboard, Archived Names Reusable

**Date:** 2026-12-27
**Status:** Accepted (2026-12-27, by the product owner)
**Author:** FitVibe team (drafted with Claude)
**Cross-References:** #808 (A1–A3), #5, #9, #15, #289, #366, #98, ADR-009, FR-010, FR-011, US-2.1-AC05, US-2.5-AC02, US-3.5-AC02

---

## Context

The audit of closed issues (#808) found three places where the documents ask for something else than what is built:

- **Exercise picker:** US-2.5-AC02 asks for search and filtering. The picker only searches.
- **Follower counts:** FR-011 asks for counts on user profiles. They are on the athlete's own Dashboard, and there is no public profile page.
- **Exercise names:** ADR-009 plans a unique name per owner, archived exercises included. The service leaves archived ones out. The database enforced nothing.

## Decision

1. **The picker searches and has no filters.** The Library keeps its filters.
2. **Follower and following counts are shown on the athlete's own Dashboard only.** Counts on profiles are no longer required, also not for the public profile in #98.
3. **The name of an archived exercise can be used again.** A name must be unique per owner among exercises that aren't archived. The same holds for global exercises.

## Consequences

- **Database:** the unique index `exercises_owner_name_active_unique` covers only rows where `archived_at` is empty. It treats all global exercises as one owner. The migration numbers existing duplicates ("Squat (2)") and records each rename in the audit log.
- **Backend:** no change in behaviour. A violation of the index answers `409 EXERCISE_DUPLICATE`.
- **Frontend:** nothing to build.
- **History:** recorded workouts keep the exercise name they were saved with, so a reused name doesn't change them.
- **If unarchiving is ever added:** it must handle a name that is in use again. Today nothing can unarchive an exercise.
- **Documentation:** ADR-009, FR-011, US-2.1-AC05, US-2.5 and US-2.5-AC02 are changed to match.

## Alternatives considered

| Option                                         | Why not                                                        |
| ---------------------------------------------- | -------------------------------------------------------------- |
| Filters by type and muscle group in the picker | Search is enough there, and the Library has filters            |
| Counts on public profiles through #98          | The Dashboard is enough                                        |
| Archived names stay blocked                    | An athlete could not reuse a name after archiving the exercise |
