# Changelog

Notable changes per release, newest first. Releases before 2.7.0 are described in their pull requests and [GitHub releases](https://github.com/Konstantinospil/FitVibe/releases).

## 2.7.0 (2027-01-01)

Includes 2.6.1, which was never released.

### Before you deploy

- **The Library is emptied once.** A migration deletes all exercises, saved workouts, programs, bookmarks and the personal records of those exercises. The seed then loads the new global exercises and workouts. Finished sessions stay, with the names of their exercises. Rolling back restores the old columns, not the data (#830).
- **Nine migrations** run, `202612300001` to `202701010002`. Changing the distance columns locks `exercise_sets` and `planned_exercise_attributes` while they are rewritten (#823).
- **Measurements stay metric after a rollback** (#826).
- **Some legal texts may need to be published again.** The migration restores the order of published texts only where their checksum proves the result (#829).

### Added

- 414 global exercises, each with one of four types: distance/duration, duration, repetition or result. An exercise has a main and a second Vibe, a main and an auxiliary body part, and equipment (#830).
- 50 global workouts to plan or start, under **Global** in the Library (#830).
- A drawing of the body to filter exercises by body area (#827).
- Calories burned, entered by hand for a finished workout. Only the athlete sees them (#831).
- Separate units for body weight (kg, lb, or stones and pounds) and lifted weight (kg or lb). Registration asks for units first, then for weight and an optional height (#826).
- Legal officers can add, remove and move parts of the legal texts in the Backoffice, in all five languages together. The cookie dialog is published with the cookie policy (#829).
- First server part of training programs (`/api/v1/programs`). The app has no pages for them yet, and plan activation still works as before (#822, #831).

### Changed

- The exercise decides the distance unit, for example km or miles for a run and metres or yards for a swim. Distances are stored in metres (#823).
- Measurements are stored in metric units only and converted for display (#826).
- The database holds the only copy of the legal texts. The Translations page refuses them (#829).
- `/privacy` and `/terms` load faster for guests (#828).

### Fixed

- The workout editor has a distance field, and saving a workout no longer drops its distance target (#820).
- Legal texts published from the Backoffice keep the order of their parts (#829).

### Removed

- The 24 exercise types, tags, MET and seconds per repetition (#830).
- Calorie and duration estimates in the workout editor, which were always "Unavailable" (#824).

### Security

- Updated `minimatch`, `@grpc/grpc-js`, `js-yaml`, `glob` and `ws` because of published advisories (#825).

### Breaking changes for API clients

- `distance` (km) in an exercise's `planned` and `actual` is now `distance_m` (metres). The old name is refused (#823).
- Measurement definitions return `minValue` and `maxValue` instead of `measurementSystem` and four range fields. Imperial units are refused (#826).
- `/exercise-types` is removed, and exercises have new fields. Values that don't fit an exercise's type are refused with `422` (#830).
- A workout's `owner` can be empty (#830).
- Calories are refused on a planned workout with `400` (#830).
- A workout used by an active program can't be removed: `409 E.WORKOUT.IN_USE` (#822).

### Known limits

- The program tables and API will change again to follow ADR-082 (#822).
- The lists of global exercises and workouts are provisional until trainers and legal officers have been consulted. Global workouts have names and descriptions in English only (#830).
