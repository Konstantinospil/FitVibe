# Exercises

**Status:** Built. The exercise list is provisional  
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
15. The list has **400 exercises**, also from activities that fitness trackers and komoot record. 14 more came with the global workouts, which need them.
16. **Yoga Nidra, Tai Chi and Qigong are workouts.** Their movements are exercises.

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

In an interval, every round has the interval's work time, also for repetitions.

## Fields

| Field                   | Values                                                                                            | Required |
| ----------------------- | ------------------------------------------------------------------------------------------------- | -------- |
| Name                    | 1 to 120 characters                                                                               | Yes      |
| Type                    | One of the four above                                                                             | Yes      |
| Main Vibe               | One of the six Vibes                                                                              | Yes      |
| Second Vibe             | Another of the six                                                                                | No       |
| Main body part          | Legs, core, arms, back, shoulders, chest, whole body                                              | No       |
| Auxiliary body part     | The same list                                                                                     | No       |
| Equipment               | One or more of 33 values                                                                          | No       |
| Description             | Up to 2,000 characters                                                                            | No       |
| Instructions and photos | See [US-2.7](../1.Product_Requirements/d.User_stories/US-2.7-exercise-photos-and-instructions.md) | No       |

Equipment values: backpack, balance gear, band, barbell, bench, bike, boat or board, box, cable, cardio machine, climbing gear, climbing wall, dumbbell, foam roller or ball, game or puzzle, horse, kettlebell, ladder or cones, machine, medicine ball, parallel bars, poles, pull-up bar, rings, skipping rope, skis or skates, sled, sports gear, strongman gear, trap bar, wall or obstacle, water gear, wheelchair.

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

There are 414 global exercises: the 400 of 31 December 2026, and 14 that the [global workouts](./library.md#global-workouts) need. The list is provisional until a trainer has reviewed it.

| What happened to the 299      | Number | Example                                              |
| ----------------------------- | ------ | ---------------------------------------------------- |
| Kept                          | 159    | Leg Press                                            |
| Renamed                       | 68     | Kayaking is now Kayak                                |
| Merged                        | 48     | Easy Run, Tempo Run 5K, Long Run and Run 10K are Run |
| Is a workout, not an exercise | 20     | Interval Run 400m, Yoga Nidra, Tai Chi Slow Form     |
| Removed                       | 4      | Sauna Session                                        |

159 exercises are new:

| Area                   | Examples                                                     |
| ---------------------- | ------------------------------------------------------------ |
| Riding                 | Horseback Ride, Rising Trot, Canter, Horse Jump              |
| Water                  | Sculling, Sweep Rowing, Canoe, Snorkel                       |
| Machines               | Backward Elliptical, Ski Erg, Recumbent Bike                 |
| Snow and mountains     | Alpine Ski, Snowshoe Hike, Via Ferrata                       |
| Team and racket sports | Soccer, Tennis, Ice Hockey, measured by time                 |
| Tai Chi and Qigong     | Cloud Hands, Separate Heaven and Earth, Standing Like a Tree |
| Yoga and Pilates       | Single poses and movements                                   |
| Track and field        | Javelin Throw, Hurdle Run                                    |

By type: 165 repetition, 124 duration, 98 distance/duration, 27 result. Skipping rope is measured by time, and ladder and cone drills by repetitions, because a yes or no would say too little about them. The second Vibes and body parts are proposals until a trainer has reviewed them.

**Sources:** the activity lists of Garmin, Apple Watch, Suunto and komoot, looked at on 31 December 2026. Only names of activities were compared; no texts were copied. Left out are motor sports, hunting, fishing and gaming. Activities made of several movements, such as HIIT, triathlon or a yoga class, are workouts.

## What's built

- The definition, the four filters with the body map, and the forms in the athlete app and the Backoffice.
- The workout editor, the Log, the live workout and corrections ask only for values that fit the type. The server refuses others.
- The second Vibe counts half in points and Vibe levels.
- An update of FitVibe empties the Library once and then loads the global exercises and workouts. Finished sessions keep the names of their exercises.

Not built:

- **Calories from a watch or an estimate** ([#338](https://github.com/Konstantinospil/FitVibe/issues/338)). Athletes type in the calories of a finished workout themselves ([Live workout](./live-workout.md#finishing)). An exercise or a plan never has any ([ADR-086](../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-086-global-workouts-and-calories.md)).
- 9 of the 20 former exercises that are workouts: Obstacle Flow Line, Assault Bike Intervals, Circuit Cardio 30 min, Contrast Squat Jump, Yin Yoga Session, Restorative Yoga, Wrist Mobility Flow, Neck Release Sequence and Gentle Pilates Flow.
- Instructions, photos and the other ideas from MuscleWiki.

## Before release

- A trainer reviews the types, second Vibes and body parts of the list.
- A legal officer reviews the list and the texts, together with the review in the [Legal Review Notice](../5.Policies/Legal_Review_Notice.md).
