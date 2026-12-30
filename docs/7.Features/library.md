# Library

**Status:** Built; changes accepted on 2026-12-30, not built yet  
**Last checked against the app:** 2026-12-30 (2.6.1)  
**Requirements:** [FR-010](../1.Product_Requirements/a.Requirements/FR-010-exercise-library.md), [FR-004](../1.Product_Requirements/a.Requirements/FR-004-planner.md), [FR-011](../1.Product_Requirements/a.Requirements/FR-011-sharing-and-community.md)  
**Stories:** [US-2.1](../1.Product_Requirements/d.User_stories/US-2.1-exercise-crud.md), [US-2.2](../1.Product_Requirements/d.User_stories/US-2.2-exercise-search.md), [US-2.3](../1.Product_Requirements/d.User_stories/US-2.3-exercise-snapshots.md), [US-2.4](../1.Product_Requirements/d.User_stories/US-2.4-global-exercises.md), [US-2.5](../1.Product_Requirements/d.User_stories/US-2.5-exercise-selector.md), [US-2.7](../1.Product_Requirements/d.User_stories/US-2.7-exercise-photos-and-instructions.md), [US-3.3](../1.Product_Requirements/d.User_stories/US-3.3-likes-bookmarks.md), [US-4.6](../1.Product_Requirements/d.User_stories/US-4.6-reusable-workouts.md), [US-4.10](../1.Product_Requirements/d.User_stories/US-4.10-four-training-levels.md), [US-24.2](../1.Product_Requirements/d.User_stories/US-24.2-adult-only-features.md), [US-2.8](../1.Product_Requirements/d.User_stories/US-2.8-public-exercises-and-reports.md), [US-2.9](../1.Product_Requirements/d.User_stories/US-2.9-one-library.md), [US-2.10](../1.Product_Requirements/d.User_stories/US-2.10-editors-that-fit-the-exercise.md), [US-3.12](../1.Product_Requirements/d.User_stories/US-3.12-one-nod-that-also-bookmarks.md)  
**Decisions:** [ADR-052](../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-052-reusable-workouts.md), [ADR-072](../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-072-exercise-picker-follower-counts-archived-names.md), [ADR-079](../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-079-community-routes-as-built-and-one-name-length.md), [ADR-082](../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-082-four-training-levels-with-versions.md), [ADR-084](../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-084-library-nods-calendar-and-live-workout.md)  
**Issue:** [#821](https://github.com/Konstantinospil/FitVibe/issues/821) (four training levels, exercise photos and instructions)

## Purpose

Athletes find exercises, workouts and programs here, create their own, and plan them.

## Decisions by the product owner

Decided before:

1. The exercise picker in the workout editor only searches. Filters stay in the Library ([ADR-072](../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-072-exercise-picker-follower-counts-archived-names.md)).
2. The name of an archived exercise can be used again ([ADR-072](../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-072-exercise-picker-follower-counts-archived-names.md)).
3. Exercises can have photos, videos and instructions, and a change to a workout reaches only new uses ([ADR-082](../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-082-four-training-levels-with-versions.md)).

Decided on 2026-12-30. Only number 14 is built.

4. The Library shows **exercises, workouts and programs** side by side, as three columns. Each has a **plus icon** at the top to add a new one.
5. Each exercise, workout and program has its own **Plan** button. For an exercise or a workout, the athlete chooses the day. For a program, the athlete chooses the start and end date.
6. The editors for **exercises, workouts, sessions and programs** share one design. The plus icon opens them.
7. **A nod is an acknowledgement and a bookmark in one**, in the Library and in the feed. The nod icon gives it and shows that it was given. Nodded elements stand at the top of the Library.
8. The editor asks for what **fits the exercise**: load and repetitions for strength, duration or distance for distance-based exercises, and so on.
9. **Every** exercise in the editor can be edited or removed, not only the last one (L9).
10. **Exercises are always public.** Workouts and programs can be private or public. Accounts without a date of birth can therefore add public exercises too (L2 rejected).
11. Public exercises of blocked or suspended athletes are hidden (L1). Public workouts of accounts without a date of birth are left out (L3).
12. Exercises are sorted by best match when searching, otherwise by name (L4).
13. What athletes write (exercises, workouts, programs) is **never translated**. Translations are only for the app's own texts, so the German description field is removed (L6).
14. The values that always said "Unavailable" are removed from the editor (L8). Done in [#824](https://github.com/Konstantinospil/FitVibe/pull/824), not merged yet.
15. A workout name that is too short gets a message that says so (L7).
16. An **FAQ page** explains terms such as Vibe or RPE, with questions as titles that open to show the answer (see the [feature index](./INDEX.md)).
17. Older documents are corrected: exercise types (L5), `PUT` instead of `PATCH` (L10), and the list of planned pages (L11).
18. Exercises have a **new definition**, with a type that fixes what can be set. MET, tags and the 24 types go away. See [Exercises](./exercises.md).
19. **The Library is purged.** FitVibe is in alpha and has no users, so nothing has to be kept or converted.
20. **Sessions aren't saved in the Library.** Athletes find them in the Calendar and the feed.
21. Public exercises can be **reported**, and the Backoffice has the page to resolve the reports.

## Screens

The pictures show the accepted design, not today's app. The names and numbers are examples.

![Accepted design of the Library](./library-screens.png)

1. **Computer:** three columns, each with a plus icon.
2. **Phone:** the same three lists as tabs.
3. **Plan:** start and end date for a program, one day for a workout or an exercise.
4. **Editor for strength:** sets, repetitions, load and rest.
5. **Editor for distance or time:** the athlete chooses one of the two.
6. **Exercise editor:** asks for the fields in [Exercises](./exercises.md).
7. **Report:** for public exercises.

The [program planner](./program-planner.md) shows the session and program editors.

## Rules today

A third tab, **Bookmarks**, lists workouts bookmarked in the feed. They can be copied into the athlete's own plan.

### Exercises

- Athletes see global exercises, their own, and public ones of other athletes. A new installation has 299 global exercises.
- Filters: search in name and description, type, muscle group, equipment and tags. With several tags, all must match.
- Results are sorted by name, 20 per page.
- **View details** shows the source and the description.
- Athletes edit and archive only their own exercises. An archived exercise stays in past workouts; the app has no way to restore it.
- Administrators manage global exercises in the Backoffice.

| Field                   | Limit                                                                          |
| ----------------------- | ------------------------------------------------------------------------------ |
| Name                    | 1 to 120 characters, unique among the athlete's exercises that aren't archived |
| Type                    | One of 24                                                                      |
| Muscle group, equipment | 120 characters each                                                            |
| Tags                    | 25, with 40 characters each                                                    |
| Description             | 2,000 characters                                                               |
| MET value               | 0.1 to 30                                                                      |
| Seconds per repetition  | 0.1 to 120                                                                     |
| Public                  | Off by default                                                                 |

### Saved workouts

- A workout is saved from its session page. It is private until the athlete makes it public.
- The list shows the newest first, 20 per page.
- **Plan** creates a private session and refuses a time that is taken. **Start now** plans the workout for this moment and starts it.
- Owners can rename a workout (2 to 100 characters), make it public or private, and remove it.
- Public workouts of blocked or suspended athletes are hidden.

### Workout editor

- Per exercise: sets, repetitions, weight, duration, target exertion, and rest after a set and after the exercise.
- Exercises can form an interval or a circuit with up to 50 rounds. Work and rest last up to 3,600 seconds each. A circuit needs at least two exercises.
- Notes have up to 1,000 characters.
- The picker shows up to 100 results.
- Only the exercise added last can be edited or removed.

## What's built

The rules above are built. Three open pull requests change the editor: [#824](https://github.com/Konstantinospil/FitVibe/pull/824) removes the "Unavailable" values, [#820](https://github.com/Konstantinospil/FitVibe/pull/820) adds a distance field, and [#823](https://github.com/Konstantinospil/FitVibe/pull/823) shows distances in units that fit the exercise.

Missing: the other decisions of 2026-12-30, photos, videos and instructions ([US-2.7](../1.Product_Requirements/d.User_stories/US-2.7-exercise-photos-and-instructions.md)), and separate workouts and sessions ([US-4.10](../1.Product_Requirements/d.User_stories/US-4.10-four-training-levels.md)).

### How the changes will work

These details are proposals that follow from the decisions.

- **Columns:** three columns need a wide screen. On a phone, the same three lists are tabs, each with its plus icon.
- **Planning one exercise** creates a workout with only that exercise on the chosen day.
- **Public exercises:** photos on them stay closed to minors and accounts without a date of birth. The form says that everyone can see the exercise, before it is saved. The author's name isn't shown, as today.
- **Purge:** it removes all exercises, including the 299 global ones, and all saved workouts and bookmarks. It runs together with the new exercise definition, and the global exercises are then written again in the new form. Until then, nothing is deleted. Finished sessions keep the names of their exercises, but their personal records are deleted, and they no longer match a body part in the Calendar's filter.
- **Nod:** the separate Bookmark button and the Bookmarks tab disappear. Nodded performances are found with a filter in the feed, because sessions aren't in the Library. They stay open to the athlete after their owner stops sharing them, as bookmarks do today. Athletes can nod their own exercises, workouts and programs, but only as a bookmark: it isn't counted. The Billboard still counts only nods for performances in the feed ([ADR-053](../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-053-nods-reward-performances.md)).
- **Reports:** see the next section.

Criteria: [US-2.8](../1.Product_Requirements/d.User_stories/US-2.8-public-exercises-and-reports.md), [US-2.9](../1.Product_Requirements/d.User_stories/US-2.9-one-library.md), [US-2.10](../1.Product_Requirements/d.User_stories/US-2.10-editors-that-fit-the-exercise.md) and [US-3.12](../1.Product_Requirements/d.User_stories/US-3.12-one-nod-that-also-bookmarks.md).

### Reports in the Backoffice

The page exists: `/admin/reports`, "Content reports". Administrators filter by status, and hide the content, dismiss the report or ban the author. Hiding and banning ask for a second factor, and every decision is audited.

It only handles feed posts and comments. It needs these additions:

1. A report can be about an exercise, a public workout or a public program.
2. The page shows what kind of content it is, with its full text.
3. **Hide** works for these too. Today the server would mark such a report as reviewed without hiding anything.
4. A hidden element can be shown again, if hiding it was a mistake.

## Open questions

None.
