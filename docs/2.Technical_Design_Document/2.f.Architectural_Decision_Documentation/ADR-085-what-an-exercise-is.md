# ADR-085: What an Exercise Is

**Date:** 2026-12-30
**Status:** Accepted by the product owner on 2026-12-31. The exercise list is provisional until trainers and legal officers have been consulted
**Author:** FitVibe team (drafted with Claude)
**Amends:** ADR-009 (data model), ADR-065 §8 (cardio rule), ADR-084 §3 and §8
**Cross-References:** FR-010, US-2.8, US-2.10, US-2.11, ADR-042 (targets), ADR-054 §5 (challenges), ADR-082 (levels), ADR-083 (distance units, PR #823), Issues #338, #382, [Exercises](../../7.Features/exercises.md)

---

## Context

An exercise today has one of 24 types that mix goals (Strength), methods (HIIT, Circuit) and places in a workout (Warm-up). Nothing says how it is measured, so a bike ride asks for repetitions. A body part is required, so chess trains the core. Calories need a MET value that no exercise has and few people understand.

## Decision

### 1. The definition

An exercise is **a way to move or progress**. A different movement is a different exercise: walk, run and hike are three, and so are back squat and front squat, or cycling and indoor cycling. Distance, speed, load and effort belong to the workout: an easy run is a run of 5 km at low speed.

A different main Vibe also makes a different exercise. So Sprint stays apart from Run.

### 2. Four types

The type fixes what can be set and in which units.

| Type              | Sets                       | Units                                                 |
| ----------------- | -------------------------- | ----------------------------------------------------- |
| Distance/duration | Distance, time or both     | km and m, or miles and yards; hours, minutes, seconds |
| Duration          | Time                       | Hours, minutes, seconds                               |
| Repetition        | Repetitions and load       | Repetitions; kg or lb                                 |
| Result            | Completed or not completed | None                                                  |

A result holds no number: each set is completed or not completed. Load is optional for every type except Result, for example a hike with a backpack. Everything is stored in metres, seconds and kilograms.

The type can't be changed once the exercise has been used, because recorded sets would lose their meaning.

One exception: in an interval, every round lasts the work time of the interval (ADR-046). So its sets hold a time, whatever the exercise measures.

### 3. Fields

- **Name** and **type** are required, and so is a **main Vibe**. A **second Vibe** is optional and counts half as much as the main one.
- A **main** and an **auxiliary body part** are optional: legs, core, arms, back, shoulders, chest or whole body.
- **Equipment** is a list of fixed values and is used as a filter. An exercise can have several or none.
- **Description**; instructions and photos follow (US-2.7).
- Tags, the 24 types, MET and seconds per repetition are removed.

### 4. What reads the new fields

- **Vibes and points** read the main and second Vibe instead of the old type. The second Vibe has a weight of 0.5. A result counts through its sets and through the time and effort of the workout.
- **Calendar:** cardio marks mean the main Vibe Endurance. The body part filter matches the main and the auxiliary body part.
- **Calories** are never shown for an exercise or a plan, only for a finished workout ([ADR-086](./ADR-086-global-workouts-and-calories.md), 2027-01-01). No athlete sees or enters a MET value.
- **Challenges** can measure distance or repetitions only for exercises of a type that has them (ADR-054 §5).

### 5. The new global exercises

There were 400 global exercises on 2026-12-31. ADR-086 added 14 movements that its workouts need. Of the 299 former ones, 159 are kept, 68 are renamed and 48 are merged into another one. 159 are new. 20 combine several movements or rounds and are workouts, not exercises. 4 are neither a movement nor progress and are removed: Sauna Session, Cold Plunge, Contrast Shower and Sleep Wind-Down.

Yoga Nidra, Tai Chi and Qigong are workouts too, like a yoga or Pilates class. The list holds their movements instead, for example Body Scan, Cloud Hands and Separate Heaven and Earth.

The new exercises come from the activities that Garmin, Apple Watch, Suunto and komoot record. Left out are motor sports, hunting, fishing and gaming, and activities made of several movements, such as HIIT or a triathlon.

ADR-086 offers global workouts, and with them the best known of these 20.

## Consequences

- **Database:** `exercises` gets `measure` (the type), `main_vibe`, `second_vibe`, `main_body_part`, `auxiliary_body_part` and `equipment` as a list. `type_code`, `muscle_group`, `tags`, `met_value`, `seconds_per_rep` and the table `exercise_types` are removed. The change runs with the Library purge (ADR-084 §3), so nothing is converted.
- **API:** `/exercise-types` is removed. The server refuses values that don't fit the type, such as repetitions for a stretch.
- **Interface:** the athlete app, the Backoffice and the live workout take their fields from one shared table of the four types.
- **Badges:** badges for running, cycling and rowing name the exercises they count, because tags are gone.
- Several runs of different length are now one exercise, so its records have to say the distance.
- A score, a height or a time can't be recorded with a result. An exercise where the number matters gets another type.
- **Body map:** FitVibe draws its own front and back view as SVG. Anatomy books and pictures on the web were used only to check proportions; nothing is traced or copied. The list of body parts stays next to it for keyboard and screen reader users.

## Alternatives Considered

| Option                                        | Reason Rejected                                                           |
| --------------------------------------------- | ------------------------------------------------------------------------- |
| Keep the 24 types and add a unit              | Types would still mix goals, methods and units                            |
| Easy Run, Long Run and Tempo Run as exercises | They are the same movement; the records would be split                    |
| MET with an explanation                       | Athletes would have to look up a value for each exercise                  |
| Result as a number completed                  | The product owner decided for yes or no; sets already count several games |
| Tags as a free filter                         | Free text can't be translated and is spelled differently by everyone      |

## Status Log

| Version | Date       | Change                                                                         | Author                     |
| ------- | ---------- | ------------------------------------------------------------------------------ | -------------------------- |
| v0.1    | 2026-12-30 | Proposed                                                                       | FitVibe team (with Claude) |
| v1.0    | 2026-12-31 | Accepted; result is yes or no, second Vibe counts half, body map               | FitVibe team (with Claude) |
| v1.1    | 2026-12-31 | 400 exercises; Yoga Nidra, Tai Chi and Qigong are workouts; interval exception | FitVibe team (with Claude) |
| v1.2    | 2027-01-01 | Calories only for finished workouts (ADR-086)                                  | FitVibe team (with Claude) |
