# FR-018 — Daily Tracking

---

**Requirement ID**: FR-018  
**Type**: Functional Requirement  
**Title**: Daily Tracking  
**Status**: Done  
**Priority**: Medium  
**Gate**: SILVER  
**Owner**: ENG  
**Created**: 2026-12-24  
**Updated**: 2026-12-30

---

## Executive Summary

FitVibe shall let athletes keep a short daily record next to their training: how they felt and slept, their body measurements, and, for adults, their fasts. The calendar shows these records together with the workouts.

## Business Context

- **Business Objective**: Show athletes how their days and their training relate.
- **Target Users**: Athletes from age 13 who gave their consent (ADR-068); the fasting tracker is for adults only (FR-017).
- **Scope Boundary**: A record, not advice. No diagnosis, clinical score, diet plan, calorie target or fasting goal.

## Traceability

- **PRD Reference**: PRD §4 FR-11 Daily Tracking
- **TDD Reference**: ADR-068, ADR-065, ADR-063, ADR-054 §8, ADR-045
- **Issues**: #292 (Journal), #291 (fasting), #293 (calendar)

## Functional Requirements

### Consent

- Journal entries, fasts, imported weights and progress photos are treated as health data. FitVibe asks for explicit consent once, before the first use, and keeps nothing without it (ADR-068).
- The question names the data, the purpose and how to withdraw. It is voluntary: without consent every other feature works as before, including measurements typed by hand.
- Consent needs a date of birth that shows an age of at least 13 (shared config). Without one, the Journal, the fasting tracker, the weight import and new progress photos aren't offered, and the app says why.
- The server refuses to create or change this data without consent. Reading, exporting and deleting always stay possible.
- Withdrawing is in Settings under Privacy. It offers the data export first, then deletes the Journal entries, the fasts, the imported weights and the progress photos.
- Every consent and withdrawal is kept as history with the version of the text, exported with the athlete's data and erased with the account.

### Journal

- `/journal` opens today and lets the athlete move to any earlier day. There is one entry per athlete and day, and saving again changes that entry.
- An entry holds mood, stress and sleep quality, each optional, each from 1 to 5. The labels are fixed:

| Value | Mood      | Stress    | Sleep quality |
| ----- | --------- | --------- | ------------- |
| 1     | Very low  | None      | Very poor     |
| 2     | Low       | A little  | Poor          |
| 3     | Okay      | Some      | Fair          |
| 4     | Good      | A lot     | Good          |
| 5     | Very good | Very high | Very good     |

- The day is the athlete's calendar day on their device, stored as a date. Travelling never moves an entry to another day.
- The same page records the measurements the athlete has turned on, through the existing measurements (FR-014). Weight has no second store.
- Weight can be imported from a CSV file with the columns `date` and `weight`, after a preview that names every row that can't be imported.

### Progress Photos

Added 2026-12-27 (ADR-071).

- The Measurements section holds the athlete's progress photos: one day's in the Journal, all of them in Settings, newest day first.
- A photo belongs to a day, today or earlier. It is scanned, re-encoded and stored without metadata such as the place.
- Only the athlete can see it. Nobody else can, not even through a share link or as an admin in the Backoffice.
- Adding a photo needs the consent above. Seeing, exporting and deleting photos never does.

### Fasting tracker

- An adult can start and end a fast, correct its start and end times, delete it, and see the running time and past fasts. At most one fast runs at a time.
- A fast is separate from workouts: it earns no points, badges, streak or Vibe change, and nothing done in a workout changes it.
- When a fast has been running for 24 hours (shared config), the athlete gets one reminder: an email and a note on the page. The fast keeps running until they end it.
- The page shows no goals, no comparison with earlier fasts and no encouragement to fast longer. A note says who should not fast without medical advice.

### Calendar

- The month view keeps today's look and adds four ways to mark the days: mood, active days, cardio and body area. Body area is replaced by a filter in the Calendar ([ADR-084](../../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-084-library-nods-calendar-and-live-workout.md), [US-4.11](../d.User_stories/US-4.11-plan-and-find-training-in-the-calendar.md), not built yet).
- Opening a day shows its workouts, Journal entry, measurements and fasts.

### Privacy

- Journal entries and fasts are visible only to the athlete. They are never shared, shown on the feed or used in leaderboards.
- They are part of the data export and are erased with the account (NFR-002).

## Non-Goals

- Wearable or cloud sync, reminders other than the one for a long fast, habit quick-log (#460), and fasting or bodyweight challenges (FR-016 phase 2).

## Related Epic

- [E25: Daily Tracking](../b.Epics/E25-daily-tracking.md)

## Dependencies

- [FR-014: Profile Measurements](./FR-014-profile-measurements.md), [FR-017: Age-based Access](./FR-017-age-based-access.md), [FR-004: Planner](./FR-004-planner.md), [NFR-002: Privacy](./NFR-002-privacy.md)

## Success Criteria (SILVER)

| Criterion                                                             | Evidence                                 |
| --------------------------------------------------------------------- | ---------------------------------------- |
| Nothing is kept without consent, and withdrawing deletes it           | US-25.5-AC01 to US-25.5-AC05             |
| One private entry per day, with fixed scales                          | US-25.1-AC01, US-25.1-AC02               |
| Measurements in the Journal use the one existing store                | US-25.1-AC03                             |
| A weight file is checked first and can be imported twice without harm | US-25.2-AC01, US-25.2-AC02               |
| One fast at a time, adults only, with a reminder, apart from workouts | US-25.3-AC01 to US-25.3-AC04             |
| Progress photos belong to a day and only to their owner               | US-25.6-AC01, US-25.6-AC02               |
| The calendar marks days by documented rules and never by colour alone | US-25.4-AC01, US-25.4-AC02, US-25.4-AC03 |

---

**Last Updated**: 2026-12-30
