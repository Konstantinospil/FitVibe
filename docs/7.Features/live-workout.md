# Live workout

**Status:** Built; changes accepted on 2026-12-30, not built yet  
**Last checked against the app:** 2026-12-30 (2.6.1)  
**Requirements:** [FR-005](../1.Product_Requirements/a.Requirements/FR-005-logging-and-import.md)  
**Stories:** [US-5.1](../1.Product_Requirements/d.User_stories/US-5.1-manual-logging.md), [US-5.5](../1.Product_Requirements/d.User_stories/US-5.5-offline-support.md), [US-5.7](../1.Product_Requirements/d.User_stories/US-5.7-correct-a-finished-workout.md), [US-5.8](../1.Product_Requirements/d.User_stories/US-5.8-one-session-at-a-time.md), [US-5.9](../1.Product_Requirements/d.User_stories/US-5.9-exercise-timer-with-sound.md)  
**Decisions:** [ADR-042](../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-042-set-prescription-and-performed-work.md), [ADR-043](../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-043-live-workout-execution-commands.md), [ADR-044](../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-044-post-workout-note-and-photo.md), [ADR-045](../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-045-workout-intake.md), [ADR-046](../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-046-interval-and-circuit-blocks.md), [ADR-069](../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-069-start-without-a-workout-and-guided-rounds.md), [ADR-073](../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-073-correcting-a-finished-workout.md), [ADR-084](../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-084-library-nods-calendar-and-live-workout.md)  
**Issue:** None

## Purpose

Athletes record a workout while they train: each set, the rest, water and food. Everything is stored at once, so they can continue after a reload or on another device.

## Decisions by the product owner

Decided before:

1. Athletes may correct a finished workout ([ADR-073](../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-073-correcting-a-finished-workout.md)).
2. The app must support starting without a planned workout, guided intervals and rest between rounds. The product owner asked for these; [ADR-069](../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-069-start-without-a-workout-and-guided-rounds.md) describes how they work.

Decided on 2026-12-30. Nothing here is built yet.

3. **Only one session can run at a time.** Starting another one asks whether to stop the current session and start the new one. A stopped session is saved as "stopped early", so no recorded set is lost.
4. An **exercise timer** shows the time left in every timed exercise, such as Tabata or a plank.
5. A **sound** tells the athlete when the time is up.
6. For an exercise added while training, repetitions are added with a **button**, and the duration is recorded when the athlete presses **Next exercise** (W1).
7. Recording **offline** is needed in a later release, but isn't part of the MVP (W2).
8. **GPX and FIT import** is needed in a later release, but isn't part of the MVP (W3).

## Screens

The pictures show the accepted design, not today's app. The names and numbers are examples.

![Accepted design of the live workout](./live-workout-screens.png)

1. **Only one session:** the athlete continues the current one, or stops it and starts the new one.
2. **Tabata:** the time left in the round, with sound.
3. **Timed exercise:** the time left, for example in a plank.
4. **Exercise added while training:** a button counts repetitions, and Next exercise saves them with the time.

The other screens of a live workout stay as they are.

## Rules today

### Starting

- `/start` opens the workout in progress. If there are several, the athlete chooses one.
- Without one, it offers **Start empty workout**. Nothing is stored until the athlete presses it.

### Recording

- The clock shows the training time without pauses, the time since the start, and the sets done.
- Each set starts with its target values. The athlete completes it, changes the values first, or skips it.
- Heart rate is optional (20 to 250 bpm).
- Recorded sets can be corrected.
- Athletes can add a set, skip an exercise, or add an exercise now or at the end.
- Rest counts down after a set. **Start set now** ends it.
- Water and food can be added at any time: up to 5,000 ml or 5,000 kcal per entry.

### Intervals and circuits

- Exercises take turns, round by round. The rest between rounds replaces the rest after a set.
- Timed rounds count down and save themselves. They catch up if the app was in the background.
- If a round ran out before the athlete opened the page, it waits for the athlete.
- The screen stays on only during timed rounds.

### Finishing

- **Save workout** completes it. **Save as stopped early** also records that it ended early.
- The note has up to 1,000 characters. The photo is visible only to the athlete.
- The athlete can enter the calories burned, for example from a watch or a machine. They are optional, visible only to the athlete, and can be corrected on the session page ([ADR-086](../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-086-global-workouts-and-calories.md)).
- Only completed sets count towards points.
- **Discard workout** asks again, then removes the workout and every recorded set. If the session was saved in the Library, that workout is removed too.

## What's built

The rules above are built. The decisions of 2026-12-30 are not. Offline recording ([US-5.5](../1.Product_Requirements/d.User_stories/US-5.5-offline-support.md)) and GPX and FIT import ([US-5.2](../1.Product_Requirements/d.User_stories/US-5.2-gpx-import.md), [US-5.3](../1.Product_Requirements/d.User_stories/US-5.3-fit-import.md)) come after the MVP.

### How the changes will work

These details are proposals that follow from the decisions.

- **One session:** the server refuses a second start too, so it also holds with two devices. The choices are "Continue current session" and "Stop it and start the new one".
- **Exercise timer:** today only timed rounds in intervals and circuits count down. The same countdown is used for every exercise with a target duration. The screen stays on while it runs.
- **Sound:** a short signal for the last 3 seconds and at the end, with a switch to turn it off. A web app can't play it reliably when the screen is locked or another app is open.
- **Exercise added while training:** each press of the button adds one repetition, and the number can still be typed. The timer runs from the start of the exercise. Distance is typed in, because the app can't measure it.

Criteria: [US-5.8](../1.Product_Requirements/d.User_stories/US-5.8-one-session-at-a-time.md) and [US-5.9](../1.Product_Requirements/d.User_stories/US-5.9-exercise-timer-with-sound.md).

## Open questions

None.
