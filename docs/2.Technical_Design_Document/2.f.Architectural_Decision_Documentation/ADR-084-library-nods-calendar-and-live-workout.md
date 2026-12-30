# ADR-084: Public Exercises, One Nod, One Running Session, and Changes to Calendar and Library

**Date:** 2026-12-30
**Status:** Accepted (2026-12-30, by the product owner)
**Author:** FitVibe team (drafted with Claude)
**Amends:** ADR-009 (visibility, languages), ADR-010 (bookmark grant), ADR-053 §1 and §2 (nods), ADR-065 §8 (body area), ADR-069 §1 and its consequence on sound, ADR-079 (bookmark route)
**Cross-References:** FR-004, FR-005, FR-010, FR-011, FR-017, FR-018, FR-019, US-2.8, US-2.9, US-2.10, US-3.12, US-4.11, US-5.8, US-5.9, US-26.1, US-26.2, ADR-055, ADR-072, ADR-082, Issue #821, [Calendar](../../7.Features/calendar.md), [Library](../../7.Features/library.md), [Live workout](../../7.Features/live-workout.md)

---

## Context

On 30 December 2026 the running app was compared with the documents for the Calendar, the Library and the live workout. The product owner reviewed the result and decided what changes. Several decisions reverse earlier ones, so they are recorded here. The feature documents hold the screens and rules.

FitVibe is in alpha and has no users. Existing data doesn't have to be kept or converted.

Until the stories below are built, the earlier decisions describe the app.

## Decision

### 1. Exercises are always public

- There are no private exercises. Workouts and programs can be private or public.
- This also holds for minors and accounts without a date of birth: an exercise describes a movement, not a person. Everything else in ADR-054 §8 stays closed to them, and so do photos on exercises (US-2.7-AC02).
- Exercises of suspended accounts and across a block are hidden, like public workouts.
- Names and descriptions written by athletes are never translated. Translations are for the app's own texts.

### 2. Public content in the Library can be reported

Reports cover exercises, public workouts and public programs, next to feed posts and comments. The Backoffice page `/admin/reports` resolves all of them. Its hide action must change the content or be refused; today it marks a report without a feed item or comment as reviewed without hiding anything.

### 3. The Library is emptied once

A migration removes all exercises, including the 299 global ones, all saved workouts and all bookmarks. It runs together with the new exercise definition, ([ADR-085](./ADR-085-what-an-exercise-is.md)), and the global exercises are written again in the new form. No saved workout is converted (ADR-082 §7).

Finished sessions stay and keep the names of their exercises. Two things are lost with the exercises: personal records, and the body part and type of earlier workouts, which the Calendar's filter and cardio marks read from the exercise.

### 4. One nod: acknowledgement and bookmark

- The nod replaces the bookmark, in the feed and in the Library.
- A nod on a feed performance keeps the rules of ADR-053 and takes over the lasting access that ADR-010 gave to a bookmark: the performance stays open to the athlete after its owner stops sharing it, until the nod is taken back, the workout is deleted or a block ends it.
- Exercises, workouts and programs in the Library can be nodded too. Athletes can nod their own, as a bookmark only.
- Only nods on feed performances count for the Billboard and the athlete of the month.
- The Bookmarks tab goes away. Nodded Library elements stand at the top of their list, and the feed gets a filter for nodded performances.

### 5. The Library has three lists

Exercises, workouts and programs stand side by side, as tabs on a phone. Each list has a plus icon that opens its editor, and each element has a Plan button. The four editors share one design and ask only for values that fit the exercise. Sessions aren't listed (ADR-082 §1).

### 6. The Calendar

- Planning asks for time and length, and refuses a time that is taken. A length has no upper limit.
- Planned days are marked, and each planned session has a Reschedule button next to dragging.
- A filter by body part, type of workout or exercise replaces the Body area marks. A workout matches a body part if at least one of its exercises trains it, so no ranking is needed.
- Start a workout always means now, and opens the live workout.
- History shows the last 6 workouts of all time and loads more on request.

### 7. One running session, and an exercise timer

- Only one session of an athlete can be in progress. Starting another one asks whether to stop the current one, which is then saved as stopped early.
- Every exercise with a target duration counts down. A sound marks the end while the page is open. ADR-069's limit stays: a web app can't play sound reliably while the phone is locked.
- For an exercise added while training, a button counts repetitions, and Next exercise saves them with the measured time.

### 8. Help and visual language

An FAQ page like the legal pages explains terms such as Vibe or RPE. MET, the first example, is removed (ADR-085). All icons come from one library in `packages/ui`, and each icon has one meaning.

### 9. After the MVP

Recording offline (US-5.5) and importing GPX and FIT files (US-5.2, US-5.3) are wanted, but not part of the MVP.

## Consequences

| Area     | Change                                                                                                                                                                                                              |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Database | `exercises.is_public` is removed; a table for Library nods; `session_bookmarks` is removed; reports can point to an exercise, workout or program; one session in progress per owner; no limits of 5 and 720 minutes |
| API      | Bookmark routes and `description_de` are removed; planning refuses overlaps; starting refuses a second session                                                                                                      |
| Privacy  | The data export and account deletion cover Library nods and the new reports                                                                                                                                         |
| Stories  | US-2.8 to US-2.10, US-3.12, US-4.11, US-5.8, US-5.9, US-26.1 and US-26.2 are new. US-3.3-AC03, US-3.3-AC04 and US-2.1-AC04 become Superseded when their replacements are built                                      |

- Nodding becomes a stronger act than bookmarking was: the count of a shared performance rises when someone only wants to find it again.
- Moderation gets more work, because every exercise is public at once.

## Alternatives Considered

| Option                                           | Reason Rejected                                                                       |
| ------------------------------------------------ | ------------------------------------------------------------------------------------- |
| Exercises private until shared (ADR-009)         | The product owner wants one public library of exercises                               |
| Public exercises only from adults                | Rejected by the product owner: an exercise isn't personal content                     |
| A nod in the Library and a bookmark in the feed  | Two actions with nearly the same meaning                                              |
| Saved sessions as a fourth list                  | Not worth a place in the Library; athletes find sessions in the Calendar and the feed |
| Several running sessions with a choice (ADR-069) | Sets end up in the wrong session                                                      |
| Keep the Body area marks                         | Exercises train several body parts, so a ranking per day is hard to define            |

## Status Log

| Version | Date       | Change   | Author                     |
| ------- | ---------- | -------- | -------------------------- |
| v1.0    | 2026-12-30 | Accepted | FitVibe team (with Claude) |
