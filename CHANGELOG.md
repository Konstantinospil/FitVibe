# Changelog

Notable changes per release, newest first. Releases before 0.14.0 are described in their pull requests and [GitHub releases](https://github.com/Konstantinospil/FitVibe/releases).

## 0.14.0 (2027-01-02)

**FitVibe continues at 0.14.0.** The numbers 1.0.0 to 2.6.0 promised a finished app; 1.0.0 is now reserved for it (ADR-090). This version follows 2.6.0 and includes 2.6.1 and 2.7.0, which were never released.

### Before you deploy

- **Run the setup wizard.** The first CD run stops on purpose and names the command. The wizard checks the settings below, makes a backup and creates the superadmin (`infra/setup/README.md`).
- **The database password is checked.** In production the backend refuses to start if the password is missing or shorter than 16 characters. Change a shorter password in PostgreSQL and in `POSTGRES_PASSWORD` first (#785).
- **Local development needs `PGPASSWORD`.** The backend no longer falls back to a password from the code. Set it in `apps/backend/.env` (#785).
- **Staging needs its own password.** It runs the production image, so set `POSTGRES_PASSWORD` for `docker-compose.staging.yml`. A database that already exists keeps its old password until you change it with `ALTER ROLE fitvibe PASSWORD`. If `.env.staging` has a `DATABASE_URL`, change the password there too (#785).
- **Metrics are off by default.** To keep them, set `METRICS_ENABLED=true` and a `METRICS_TOKEN` of at least 32 characters, and give Prometheus the same token. With metrics enabled but no such token, the backend refuses to start (#786).
- **Kubernetes:** add `metrics-token` to the secret `fitvibe-secrets`. `infra/kubernetes/secrets.yaml` is no longer in git. Keep a copy if you changed it, because updating your checkout can delete it (#790).
- **Administrators sign in to the Backoffice once more** after the update. Athletes stay signed in (#789).
- **The Library is emptied once.** A migration deletes all exercises, saved workouts, programs, bookmarks and the personal records of those exercises. The seed then loads the new global exercises and workouts. Finished sessions stay, with the names of their exercises. Rolling back restores the old columns, not the data (#830).
- **Nine migrations** run, `202612300001` to `202701010002`. Changing the distance columns locks `exercise_sets` and `planned_exercise_attributes` while they are rewritten (#823).
- **Measurements stay metric after a rollback** (#826).
- **Some legal texts may need to be published again.** The migration restores the order of published texts only where their checksum proves the result (#829).

### Added

- A setup wizard for the server: keeps the data or starts empty, writes `.env`, and creates the first superadmin. CD stops if a version needs it (ADR-090).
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

- The first superadmin can be created on a production server. The command needed a tool that the image doesn't have (ADR-090).
- CD can deploy to an empty database (ADR-090).
- `.env.example` names the mail settings as the backend reads them.
- The workout editor has a distance field, and saving a workout no longer drops its distance target (#820).
- Legal texts published from the Backoffice keep the order of their parts (#829).

### Removed

- The 24 exercise types, tags, MET and seconds per repetition (#830).
- Calorie and duration estimates in the workout editor, which were always "Unavailable" (#824).

### Security

- Unexpected errors no longer show clients their text, code or details in production. The log still has them, under the request ID (#787).
- `/metrics` needs a token, and no web server passes it on (#786).
- A refresh token no longer works as an access token. Tokens name their type, issuer and audience (#789, ADR-089).
- The first administrator can't get a common password or the example password from `.env.example`, neither from the seed nor from the script. The example values are empty now (#788).
- The command that creates an administrator checks and stores passwords like the app does, with Argon2id instead of bcrypt. Outdated copies of the script are gone (#792).
- Stored files are checked against the exact storage folder, not only the beginning of its path (#791).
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
