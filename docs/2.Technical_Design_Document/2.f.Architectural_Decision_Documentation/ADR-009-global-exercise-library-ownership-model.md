# ADR-009 — Global Exercise Library Ownership Model

> **File:** docs/2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-009-global-exercise-library-ownership-model.md  
> **Purpose:** Balance a curated global exercise catalog with user customization and extension.

---

id: ADR-009
title: "Global Exercise Library Ownership Model"
status: "Accepted; visibility and languages amended by ADR-084"
date: "2025-10-13"
owners: ["Dr. Konstantinos Pilpilidis"]
version: "1.3"
links:

- TDD §4.3: "Exercises module"
- TDD §6.2.6: "Data modeling choices"

---

> **Amended by [ADR-084](./ADR-084-library-nods-calendar-and-live-workout.md) (2026-12-30):** exercises are always public, athletes' texts are never translated, and the library is emptied and written again with a new exercise definition ([ADR-085](./ADR-085-what-an-exercise-is.md)). The rules below describe the app until US-2.8 is built.

## Context

FitVibe ships a **global exercise library** (curated by admins) but must allow users to define custom exercises. We require a model that avoids naming conflicts, supports localization, and keeps admin updates from clobbering user customizations.

## Decision

Use **admin‑owned global records** where `owner_id IS NULL`. **User‑owned** exercises have `owner_id = <user_id>`. Enforce **normalized uniqueness** among exercises that aren't archived: the unique index `exercises_owner_name_active_unique` on `(owner_id, lower(btrim(name)))`, `NULLS NOT DISTINCT`, `WHERE archived_at IS NULL`. All global exercises count as one owner.

### Rules

- Global exercises are created, edited and archived by administrators in the Backoffice. Every athlete sees them.
- Athletes create their own exercises. These are private unless their owner makes them public (`is_public`); a public one can be found by everyone and changed only by its owner.
- The list holds the athlete's own, the global and the public exercises together, sorted by name. None of them hides another: an own exercise may have the same name as a global one.
- A name that the same owner already uses is refused with `409 EXERCISE_DUPLICATE`. The app doesn't suggest similar global exercises.
- Exercises have one name and one description, in the language they were written in. The API also accepts `description_de`, but drops it (corrected 2026-12-30).
- Archiving hides an exercise and keeps its record. Workouts keep the name as it was when they were logged (`session_exercises.exercise_name`).

### Not built

The first version of this decision also described copies of global exercises that stay linked to their source (`source_exercise_id`), own exercises that take the place of global ones, suggestions of similar names, a `slug`, and translated names (`exercise_translations`). None of it was built and no requirement asks for it. An athlete who wants a changed version creates an own exercise. Building any of it needs a new decision.

### Data model (key fields)

- `exercises(id, owner_id NULLABLE, name, type_code, muscle_group, equipment, tags, is_public, description, archived_at)`
- The unique index above.

## Consequences

- Clean separation of curated vs. personal content.
- Changes by an administrator never touch an athlete's own exercises.
- The list can hold two exercises with the same name, one own and one global.

## Alternatives Considered

- **Single global set only**: Blocks personalization.
- **Per-user only**: No shared catalog; duplicates proliferate.

## QA & Acceptance

- `tests/backend/integration/exercise-name-uniqueness.integration.test.ts`: unique names per owner, also for simultaneous requests.
- `tests/backend/integration/global-exercises.integration.test.ts`: management, access, and what athletes are offered.
- `tests/backend/integration/exercise-snapshots.integration.test.ts`: names in recorded workouts.

## Change Log

- **1.0 (2025-10-13):** Initial proposal.
- **1.1 (2026-12-27):** The name of an archived exercise can be used again (ADR-072). The database now enforces the rule (migration `202612270001`, #808 A1).
- **1.2 (2026-12-28):** Describes what is built (#808 C7). Linked copies, precedence of own exercises, suggestions, slugs and translated names are listed as not built.
- **1.3 (2026-12-30):** Amended by [ADR-084](./ADR-084-library-nods-calendar-and-live-workout.md): always public, no translations. The German description was never stored; the text said it was.
