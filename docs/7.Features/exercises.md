# Exercises

**Status:** Definition decided on 2026-12-30 and 2026-12-31. The body map is built in its own pull request; the rest is not built yet  
**Last checked against the app:** 2026-12-31 (2.6.1)  
**Requirements:** [FR-010](../1.Product_Requirements/a.Requirements/FR-010-exercise-library.md)  
**Stories:** [US-2.7](../1.Product_Requirements/d.User_stories/US-2.7-exercise-photos-and-instructions.md), [US-2.8](../1.Product_Requirements/d.User_stories/US-2.8-public-exercises-and-reports.md), [US-2.10](../1.Product_Requirements/d.User_stories/US-2.10-editors-that-fit-the-exercise.md), [US-2.11](../1.Product_Requirements/d.User_stories/US-2.11-what-an-exercise-is.md)  
**Decisions:** [ADR-085](../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-085-what-an-exercise-is.md), [ADR-084](../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-084-library-nods-calendar-and-live-workout.md)  
**Issue:** [#338](https://github.com/Konstantinospil/FitVibe/issues/338) (calories), [#382](https://github.com/Konstantinospil/FitVibe/issues/382) (search)

## Purpose

An exercise is a way to move or progress. It is the smallest unit of training: workouts are built from exercises. The [Library](./library.md) describes where athletes find and create them.

## Decisions by the product owner

1. **A different movement is a different exercise.** Walk, run and hike are three. Squat and front squat are two, and so are cycle and indoor cycle.
2. **Distance, speed, load and effort belong to the workout.** An easy run is a run of 5 km at low speed.
3. An exercise has a **name**, a **description** and one of **four types**. The type fixes the units, and so what can be set in a workout.
4. It has a **main and a second Vibe**, and a **main and an auxiliary body part**. A leg curl trains the legs; a squat trains the legs and, as auxiliary, the whole body.
5. Playing chess or solving a puzzle is an exercise too.
6. Load is optional for every type except Result.
7. A different main Vibe also makes a different exercise, so Sprint stays apart from Run.
8. Yoga poses are measured by duration.
9. Sauna Session, Cold Plunge, Contrast Shower and Sleep Wind-Down are removed. Exercises that combine several rounds or movements become workouts.
10. **Equipment** stays as a filter. Tags and MET are removed.
11. **A result is yes or no:** completed or not completed. It holds no number.
12. The **second Vibe counts half** as much as the main one.
13. The **body map** is built, with FitVibe's own drawing that can be tapped.
14. The exercise list is **provisionally accepted**. Trainers and legal officers are consulted later.

## Screens

![Design of the exercise screens](./exercises-screens.png)

1. **Find an exercise:** search and four filters, with Plan and Add to workout on each card.
2. **Body map:** tap an area on the front or the back. The list next to it does the same.
3. **Types:** each type asks only for its own values.
4. **Instructions:** numbered steps and two photos. A proposal for US-2.7.

The form for a new exercise is in the [Library](./library.md).

## The four types

| Type              | The athlete sets                               | Units                                   | Examples                             |
| ----------------- | ---------------------------------------------- | --------------------------------------- | ------------------------------------ |
| Distance/duration | Distance, time or both                         | km and m, or miles and yards; h, min, s | Run, Cycle, Swim Freestyle           |
| Duration          | Time                                           | h, min, s                               | Hamstring Stretch, Plank, Warrior I  |
| Repetition        | Repetitions and load                           | Repetitions; kg or lb                   | Back Squat, Pull-Up                  |
| Result            | Nothing; afterwards completed or not completed | None                                    | Chess, Rubik's Cube, Boulder Problem |

Sets, rest and effort can be set for every type. Three games of chess are three sets, and each one is completed or not. Speed is worked out when both distance and time are set.

## Fields

| Field                   | Values                                                                                            | Required |
| ----------------------- | ------------------------------------------------------------------------------------------------- | -------- |
| Name                    | 1 to 120 characters                                                                               | Yes      |
| Type                    | One of the four above                                                                             | Yes      |
| Main Vibe               | One of the six Vibes                                                                              | Yes      |
| Second Vibe             | Another of the six                                                                                | No       |
| Main body part          | Legs, core, arms, back, shoulders, chest, whole body                                              | No       |
| Auxiliary body part     | The same list                                                                                     | No       |
| Equipment               | One or more of 30 values                                                                          | No       |
| Description             | Up to 2,000 characters                                                                            | No       |
| Instructions and photos | See [US-2.7](../1.Product_Requirements/d.User_stories/US-2.7-exercise-photos-and-instructions.md) | No       |

Equipment values: backpack, balance gear, band, barbell, bench, bike, boat or board, box, cable, cardio machine, climbing wall, dumbbell, foam roller or ball, game or puzzle, kettlebell, ladder or cones, machine, medicine ball, parallel bars, poles, pull-up bar, rings, skipping rope, skis or skates, sled, sports gear, strongman gear, trap bar, wall or obstacle, water gear.

## Finding an exercise

- **Search** by name, best match first.
- **Filters:** type, Vibe, body part and equipment. They can be combined.
- The filters of body part and Vibe match the main and the second value. Exercises with the main value come first.

### Ideas from MuscleWiki

[MuscleWiki](https://musclewiki.com/de-de/) was looked at on 30 December 2026. The body map is decided. The other ideas are proposals:

| Idea                                                   | In FitVibe                                                                                                      |
| ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| A drawing of the body, front and back, to tap a muscle | A **body map** as a second way to use the body part filter. The list stays for keyboard and screen reader users |
| Equipment chosen first, next to the drawing            | The app **remembers the equipment** the athlete has                                                             |
| Numbered steps with a picture from two sides           | **Instructions as numbered steps**, with up to two photos                                                       |
| Buttons on the card itself                             | Nod, Plan and Add to workout on the card, without opening the details                                           |

Its terms don't allow copying texts, pictures or the muscle map into another product. FitVibe uses its own drawing, texts and photos.

## The new exercise list

The 299 global exercises become 249. The full list with every change is with the product owner until US-2.11 is built. It is provisional until a trainer has reviewed it.

| What happens      | Number | Example                                                                |
| ----------------- | ------ | ---------------------------------------------------------------------- |
| Kept              | 160    | Leg Press                                                              |
| Renamed           | 70     | Kayaking is now Kayak                                                  |
| Merged            | 49     | Easy Run, Tempo Run 5K, Long Run and Run 10K become Run                |
| Becomes a workout | 16     | Interval Run 400m                                                      |
| Removed           | 4      | Sauna Session                                                          |
| New               | 5      | Treadmill Run, Jigsaw Puzzle, Upward-Facing Dog, Warrior I, Warrior II |

By type: 109 repetition, 72 duration, 43 distance/duration, 25 result. Skipping rope is measured by time, and ladder and cone drills by repetitions, because a yes or no would say too little about them. The second Vibes and body parts are proposals until a trainer has reviewed them.

## What's built

Only the body map, in its own pull request: on the Library's Exercises tab, it filters by today's muscle groups. Nothing else is built. Today, an exercise has one of 24 types, a muscle group, equipment and tags as free text, and a MET value. See [Library](./library.md), "Rules today".

## Before release

- A trainer reviews the types, second Vibes and body parts of the list.
- A legal officer reviews the list and the texts, together with the review in the [Legal Review Notice](../5.Policies/Legal_Review_Notice.md).
