# ADR-086: Global Workouts, and Calories Only for Finished Workouts

**Date:** 2027-01-01
**Status:** Accepted by the product owner on 2027-01-01. The workout list is provisional until trainers and legal officers have been consulted
**Author:** FitVibe team (drafted with Claude)
**Amends:** ADR-052 §1 (every workout has an owner), ADR-085 §4 (calories), the calories section of the [Program planner](../../7.Features/program-planner.md)
**Cross-References:** FR-010, US-4.6, US-2.11, ADR-046 (blocks), ADR-082 (workout versions), Issue #338, [Library](../../7.Features/library.md)

---

## Context

20 former exercises are workouts (ADR-085), and a new athlete finds an empty list of workouts. The product owner asked for 50 established workouts for everyone. But a workout points to a session of its owner (ADR-052), and nobody owns these.

Calories were to be estimated from an exercise's type, speed and effort. They depend on the person, so a number on an exercise or a plan would be wrong for almost everyone.

## Decision

### 1. A workout without an owner is global

- As with exercises (ADR-009), a workout without an owner belongs to everyone. It is always public.
- It holds its planned structure, its length and a description itself, because it has no session to point to. The structure has the form of a request that plans a session.
- Athletes look at it, plan it or start it like any other workout. The planned session is their own and private, and the description becomes its note.
- Nobody can rename, share or remove a global workout in the app. The list is the file `global-workouts.json`, and every update of FitVibe writes it again.
- Programs can't use global workouts until ADR-082 is built. Its workout versions then replace the stored structure.

### 2. The first 50

They cover strength, endurance, intervals, Tabata, Hyrox, CrossFit benchmarks, yoga, Qigong and Tai Chi. Loads that differ for women and men are in the description, not in the targets: a target would suggest one load to everybody.

14 movements were missing in the Library and were added, such as Sit-Up, Bodyweight Squat and Wall Ball Shot.

### 3. Calories belong to a finished workout

- No exercise, workout, program or planned session shows or stores calories.
- The server accepts calories only together with a finished workout. Otherwise it answers `400 E.SESSION.CALORIES_WITHOUT_RESULT`.
- How the number gets there is open: typed in, read from a device, or estimated from the athlete's weight and heart rate.

## Consequences

- `workout_templates` gets `description`, `planned_duration_min` and `structure`. `owner_id` and `source_session_id` can be empty, but only together.
- The API has a third list, `scope=global`. `owner` is empty for global workouts.
- Names and descriptions are English only, like those of the global exercises.
- **Names of others:** CrossFit, Hyrox and the benchmark names belong to others. They are used here to say what a workout is. A legal officer checks this before release.

## Alternatives Considered

| Option                                   | Reason Rejected                                                                                      |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| A FitVibe account that owns the workouts | It would need exceptions in sign-in, search, rankings, blocking, the Backoffice and account deletion |
| Wait for ADR-082                         | Athletes would start with an empty list until four levels are built                                  |
| Loads as targets                         | One load for women and men, beginners and experts would be wrong and unsafe                          |
| Estimated calories on plans              | The product owner decided against it: calories are too individual                                    |

## Status Log

| Version | Date       | Change   | Author                     |
| ------- | ---------- | -------- | -------------------------- |
| v1.0    | 2027-01-01 | Accepted | FitVibe team (with Claude) |
