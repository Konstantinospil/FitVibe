# Program planner

**Status:** Accepted on 2026-12-30, being built  
**Last checked against the app:** 2026-12-30 (2.6.1)  
**Requirements:** [FR-004](../1.Product_Requirements/a.Requirements/FR-004-planner.md), [FR-010](../1.Product_Requirements/a.Requirements/FR-010-exercise-library.md)  
**Stories:** [US-4.10](../1.Product_Requirements/d.User_stories/US-4.10-four-training-levels.md), [US-4.7](../1.Product_Requirements/d.User_stories/US-4.7-training-programs.md), [US-4.8](../1.Product_Requirements/d.User_stories/US-4.8-start-a-fitted-plan.md), [US-4.9](../1.Product_Requirements/d.User_stories/US-4.9-rotation-and-repeating-programs.md), [US-2.7](../1.Product_Requirements/d.User_stories/US-2.7-exercise-photos-and-instructions.md)  
**Decisions:** [ADR-081](../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-081-training-programs-fitted-to-the-athlete.md), [ADR-082](../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-082-four-training-levels-with-versions.md), [ADR-084](../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-084-library-nods-calendar-and-live-workout.md)  
**Issue:** [#821](https://github.com/Konstantinospil/FitVibe/issues/821)

## Purpose

Athletes build a training program week by week, from sessions they can use on several days. FitVibe then fits the program to their dates and level.

## The four levels

| Level        | What it defines                                                                         | Example                          |
| ------------ | --------------------------------------------------------------------------------------- | -------------------------------- |
| **Exercise** | One movement, with instructions, photos and videos                                      | Cycling                          |
| **Workout**  | Exercises in order, each with sets, load, repetitions, distance or time, and the breaks | Long bike                        |
| **Session**  | Workouts in order, and the break between them                                           | Cardio: Mobility, then Long bike |
| **Program**  | Sessions on the days of each week, over a period                                        | Ironman preparation, 26 weeks    |

Exercises, workouts and programs are saved in the [Library](./library.md). Sessions aren't: athletes find them in the Calendar and the feed.

**Worked example.** "Ironman preparation" lasts 26 weeks with 4 sessions per week. Week 1 has Cardio, Explosive strength, Swim and run (specific) and Recovery. Cardio is Mobility followed by Long bike. Long bike is:

| Exercise             | Target                    | Break after | Weekly load    |
| -------------------- | ------------------------- | ----------- | -------------- |
| Easy ride (warm-up)  | 10 km                     | None        | Stays the same |
| Long ride            | 20 km at 150 W or 150 bpm | None        | Distance grows |
| Easy ride (ride-out) | 5 km                      | None        | Stays the same |

Its description says "Ride in Zone 2 for the entire duration".

## Decisions by the product owner

1. The planner has **one tab per week**. Each week shows its days, and sessions are added to days.
2. When adding a session, the athlete **creates a new one or uses an existing one**.
3. There are **four levels**: exercise, workout, session, program.
4. Exercises can have **photos, videos and instructions**.
5. A workout sets the exercises, load, repetitions or distance, sets and the break between sets. A session sets its workouts and the break between them.
6. The weekly load increase is **10% by default**. The athlete can keep it, set one fixed percentage, or set each week. The app warns only **above 25%** in one week.
7. The planner is a **program wizard** with Previous and Next.
8. Two **checkboxes** say whether the program has a **build-up phase** and a **taper phase**, for training towards an event.
9. **Weeks can have different numbers of sessions.**
10. Changing a saved workout affects **only new uses**. Programs that already use it stay the same.
11. Athletes can upload photos, and videos too if that is easy. It isn't (see Photos and videos), so **photos come first and videos follow as their own step**.
12. **Sessions aren't saved in the Library.** Existing sessions come from this program, the Calendar or the feed.
13. **The Library is purged.** FitVibe is in alpha and has no users, so saved workouts aren't converted.

## Screens

![Six phone screens of the program wizard](./program-planner-screens.png)

1. **Basics.** Name, type, length and the two phase checkboxes. A ticked phase asks for its number of weeks. Both start unticked; all other weeks are main training.
2. **Weeks.** One tab per week with its days. "Copy week" copies its sessions to later weeks. On a computer, the days are seven columns.
   - **Add a session** opens on top: use a session from this program, the Calendar or the feed, or create a new one.
   - **Session builder** opens on top: workouts in order, with their exercises and breaks.
3. **Weekly load.** Default, fixed or week by week, with the total compared to week 1.
4. **Review.** The summary, anything missing, who can see it, and Save or Save and start.

## Rules

Proposed with the design and accepted by the product owner on 30 December 2026.

### Wizard

- Every step is saved as a private draft, so a 26-week program can be finished later.
- Finished steps can be opened directly from the step bar. Editing a saved program uses the same wizard.
- An incomplete program can be saved, but not started or made public. A week without sessions must be marked as a rest week.
- Variants, such as 3 or 4 sessions per week, are added in Review as a copy to adjust.

### Phases

- Without a taper, a plan that is far too long is cut from the end. With a taper, the taper is always kept.
- Without a build-up phase, the program starts with main training.

### Weeks and days

- A day can have several sessions, as triathletes often train twice a day.
- The day in the planner is a suggestion. When starting, sessions move to the athlete's own training days in the same order.

### Weekly load

- **What grows:** each exercise in a workout says what grows: distance, time, weight, repetitions or nothing. Power, heart rate and warm-ups never grow by themselves.
- **Compounding:** each building week grows from the building week before it. 10% every week becomes 2.9 times the load after 12 weeks and 10.8 times after 26. The planner therefore always shows the total.
- **Recovery and taper weeks** are set as a reduction from the last building week, for example −30%. The next building week continues from the last building week. The app offers a recovery week every fourth week.
- **Warning:** above 25% in a week, the app warns but doesn't forbid it. Smaller steps also add up: 20% every week is 7.4 times the load after 12 weeks. The total next to each week shows this.
- **No double increase:** a session edited by hand in one week keeps those values.
- **Shortened plans:** the percentages apply to the weeks that remain, so removing a week creates no jump. This replaces the load limit in ADR-081 §6. Repeated weeks don't grow.

### Reuse and privacy

- A program can use every workout the athlete can see: own, other athletes' public and global ones (decided 2027-01-01, [ADR-086](../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-086-global-workouts-and-calories.md)). Workouts can use every exercise in the same way.
- A session keeps the version of the workouts it was given. Later changes to a workout apply only when it is added again.
- When a newer version of a workout exists, the planner offers "Use the new version". Nothing changes without that tap.
- Editing a session inside the planner asks: only this day, or every day in this program.
- Using a session from the Calendar or the feed copies it into the program. A copy from the feed keeps the creator's name, and stays when the original is removed.
- Started plans and sessions in the calendar never change.
- Everything is private until shared. Sharing a program shows the content of its sessions and workouts, as in ADR-081 §3.

### Calories

- The planner shows none. Calories are too individual for a plan, so only a finished workout has them (decided 2027-01-01, [ADR-086](../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-086-global-workouts-and-calories.md)).

### Photos and videos

- **Photos** are easy: FitVibe already checks, scans and resizes images for avatars and session photos.
- **Videos** aren't easy yet. Uploads are held in memory and limited to 6 MB by the server, there is no video conversion, and nothing plays videos in parts. A 30-second phone video is usually larger than 6 MB. Videos need limits for length and size, conversion, more storage and captions.
- Embedding YouTube is blocked by today's security policy and would send data to Google.
- Public exercises with media follow the age rules (FR-017) and can be reported.

## What's built

Only the server part of programs exists (PR #822), in its first form without days, optional phases or versions. It already accepts other athletes' public workouts and global ones, as copies. No page uses it, and plan activation (US-4.2) still works.

## What changes in FitVibe

| Area               | Today                                                                                                     | Needed                                                                                                                    |
| ------------------ | --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Saved workouts     | A "workout" is a pointer to one whole session (ADR-052)                                                   | Workouts become saved definitions of their own. Session definitions belong to a program. **ADR-082 replaces ADR-052**     |
| Existing workouts  | In the Library                                                                                            | Purged, together with all exercises and bookmarks                                                                         |
| Calendar sessions  | A flat list of exercises, some grouped as circuits or intervals                                           | Exercises grouped by workout, with breaks between workouts. Circuits stay inside a workout                                |
| Targets            | Repetitions, weight, distance, time, effort, rest                                                         | Also power and heart rate. **ADR-042 §9 says a target never holds a heart rate; this changes**                            |
| Exercises          | Name and description                                                                                      | Instructions, photos, videos                                                                                              |
| Programs (PR #822) | Same number of sessions every week, at most 7, a taper required, no days, a used workout can't be removed | Days, varying weeks, several sessions per day, optional phases, load per week. Versions make the removal rule unnecessary |

Scheduling still copies a definition into the calendar session. Live workouts, points and corrections therefore keep working on that copy.

## Build order

1. The four levels with versions: tables, the purge, and the Library (US-4.10)
2. Program wizard: Basics, Weeks and Review, with the session builder (US-4.7)
3. Weekly load, and starting a fitted plan (US-4.8)
4. Exercise photos and instructions (US-2.7)
5. Exercise videos, after a decision on limits, conversion and storage
6. Rotation and repeating programs (US-4.9)

## Out of scope

Coaches assigning programs to athletes (FR-012), and programs written by AI.

## Before release

A coach should review the 10% default, the 25% warning, the recovery week and the taper reduction.
