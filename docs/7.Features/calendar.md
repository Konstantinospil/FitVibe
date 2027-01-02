# Calendar

**Status:** Built; changes accepted on 2026-12-30, not built yet  
**Last checked against the app:** 2026-12-30 (2.6.1)  
**Requirements:** [FR-004](../1.Product_Requirements/a.Requirements/FR-004-planner.md)  
**Stories:** [US-4.1](../1.Product_Requirements/d.User_stories/US-4.1-plan-crud.md), [US-4.2](../1.Product_Requirements/d.User_stories/US-4.2-plan-activation-progress.md), [US-4.3](../1.Product_Requirements/d.User_stories/US-4.3-drag-and-drop-scheduling.md), [US-4.4](../1.Product_Requirements/d.User_stories/US-4.4-mobile-touch-gestures.md), [US-4.6](../1.Product_Requirements/d.User_stories/US-4.6-reusable-workouts.md), [US-25.4](../1.Product_Requirements/d.User_stories/US-25.4-see-my-days-in-the-calendar.md), [US-4.11](../1.Product_Requirements/d.User_stories/US-4.11-plan-and-find-training-in-the-calendar.md)  
**Decisions:** [ADR-029](../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-029-backend-state-ownership-and-consistency-invariants.md), [ADR-046](../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-046-interval-and-circuit-blocks.md), [ADR-052](../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-052-reusable-workouts.md), [ADR-081](../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-081-training-programs-fitted-to-the-athlete.md), [ADR-082](../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-082-four-training-levels-with-versions.md), [ADR-084](../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-084-library-nods-calendar-and-live-workout.md)  
**Issue:** [#821](https://github.com/Konstantinospil/FitVibe/issues/821) (the program planner replaces training plans)

## Purpose

Athletes see their training by month, week and day. They plan workouts, move them, and see what they trained and how they felt.

## Decisions by the product owner

Decided on 2026-12-30. Nothing here is built yet.

1. Programs replace today's training plans and their activation ([ADR-081](../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-081-training-programs-fitted-to-the-athlete.md)). A session and a workout become separate levels ([ADR-082](../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-082-four-training-levels-with-versions.md)).
2. A **filter** in Month, Week and Day finds training by body part, type of workout (its dominant Vibe) or exercise.
3. The **Body area** display is removed. The filter replaces it.
4. Each planned session gets a visible **Reschedule** button. Dragging stays the main way to move one.
5. **History** shows the last 6 workouts of all time, and a **More** link loads more.
6. The limit of 5 to 720 minutes for a session is removed.
7. **Plan a workout** asks for time and length (C1).
8. Overlapping sessions are refused when planning too (C2).
9. Month view marks days that have planned workouts (C3).
10. **Start a workout** always starts now, whatever day is selected (C4), and opens the live workout (C5).
11. All icons come from one icon library (see the [feature index](./INDEX.md)).

## Screens

The pictures show the accepted design, not today's app. The names and numbers are examples.

![Accepted design of the Calendar](./calendar-screens.png)

1. **Month:** done and planned days have their own mark. Each planned session has a Reschedule button.
2. **Filter:** by body part, type of workout or exercise.
3. **Week:** dragging moves a session. **Day** works the same way with one day.
4. **Plan a workout:** asks for time and length, and refuses a time that is taken.
5. **History:** the last 6 workouts, and More.
6. **Reschedule:** changes day, time and length without dragging.

## Rules today

### Views

- The Calendar opens in Month view, with today selected.
- Week and Day show 6:00 to 22:00, and more if a session lies outside these hours.
- "Show on the days" offers Workouts, Mood, Active days, Cardio and Body area. The device remembers the choice.
- In Workouts, a day is coloured if a workout is in progress, completed, or if all its workouts are canceled.

### Selected day

- It lists the day's workouts with time, number of exercises and **Details**.
- It also shows the day's journal entry, measurements and fasts. Fasts are for adults only.
- **Open in Journal** isn't offered for future days.
- **History** shows the last 6 completed workouts of the loaded month. **Weekly workout plan** shows what is planned from the selected day to Sunday.

### Moving and resizing

- Only planned sessions can be moved or resized.
- There are three ways: drag the handle (mouse or touch), keyboard (Space, arrow keys, Enter to drop, Escape to cancel), or the dialog, which opens when the handle is pressed.
- Moving in Month view keeps the time of day. In Week and Day view, a session moves by whole hours and keeps its minutes.
- A session lasts 5 to 720 minutes; 60 is the default.
- Moving a session onto another one is refused. Sessions may follow each other directly, and canceled ones take no time.
- A time that doesn't exist because the clocks change is refused.
- Screen readers announce each change.

### Planning and starting

- **Plan a workout** and **Start a workout** open the workout editor for the selected day. The [Library](./library.md) describes the editor.
- **Manage training plans** creates, edits, activates and archives plans. The [Program planner](./program-planner.md) will replace it.

## What's built

The rules above are built. At most 200 sessions are loaded for the 42 days in the grid. The decisions of 2026-12-30 are not built.

### How the changes will work

These details are proposals that follow from the decisions.

- **Filter:** one list with three groups: body part, type of workout, exercise. Days and sessions that don't match are dimmed, not hidden, so the athlete still sees what is planned.
- **Body part:** a workout matches if at least one of its exercises trains that part. This avoids ranking body parts, which is why the Body area display was dropped.
- **Length:** a session needs at least 1 minute. There is no upper limit, and 60 minutes stays as the first suggestion.

Criteria: [US-4.11](../1.Product_Requirements/d.User_stories/US-4.11-plan-and-find-training-in-the-calendar.md). After the Library purge ([ADR-084](../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-084-library-nods-calendar-and-live-workout.md) §3), finished workouts no longer match a body part, because it is read from the exercise.

## Open questions

None.
