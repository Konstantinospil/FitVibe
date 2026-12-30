# ADR-065: Daily tracking — Journal, weight import, fasting and calendar

**Date:** 2026-12-24
**Status:** Accepted (product owner, 2026-12-24)
**Author:** FitVibe team (drafted with Claude)
**Cross-References:** FR-018, E25, ADR-063 (scope), ADR-054 §8 (adults only), ADR-049, ADR-045 (intake), issues #291, #292, #293

---

> **Amended by [ADR-084](./ADR-084-library-nods-calendar-and-live-workout.md) (2026-12-30):** the Body area marks in the Calendar (§8) are replaced by a filter by body part, type of workout or exercise. The other marks stay. Not built yet (US-4.11). With [ADR-085](./ADR-085-what-an-exercise-is.md), cardio means the main Vibe Endurance.

## Context

ADR-063 brought the Journal, the fasting tracker and the calendar modes back into Milestone 2, with a requirement first. The issues leave several points open that change what gets built.

## Decision

1. **Scales of 1 to 5** for mood, stress and sleep quality, with fixed labels, all optional. A higher number is better for mood and sleep and worse for stress; every screen shows the label, not only the number.
2. **A Journal day is a date, not a time.** `journal_entries` is unique on `(user_id, entry_date)`. The device names the day.
3. **Fasts are intervals in their own table** (`fasts`, start and end with time zone), separate from sessions and intake. A partial unique index allows one running fast per athlete; overlaps are refused in the same transaction, with the athlete's row locked.
4. **A fast has no upper limit; after 24 hours the athlete gets one reminder.** The product owner chose a reminder over ending the fast. The fast keeps running until the athlete ends it.
   - The app has no notification system, so the reminder is an **email** plus a note on the fasting page. The note is computed from the start time and shows whenever the app is open.
   - The email is a delayed job in the existing queue. The job reads the fast again before sending: nothing goes out if the fast was ended, deleted, moved or already reminded, or if the account is no longer an active adult. `reminder_sent_at` makes it one email per fast.
   - The subject doesn't mention fasting, because a subject line is visible to others.
   - A fast entered with a start more than 24 hours ago gets the note but no email: the athlete is in the app at that moment.
   - The upper limit on daily hours that ADR-054 asks for concerns fasting challenges and is set with FR-016 phase 2.
5. **No rewards for fasting:** no points, badges, streaks or goals.
6. **The catalogue exercise "Intermittent Fasting Window" is deleted.** Every athlete, minors included, could log it and earn Regeneration points, which contradicts FR-017 and point 5. It leaves the seed data and a migration removes the row. Workouts that contain it keep the entry, its name and the points already earned; if an athlete's points are rebuilt from scratch, those entries no longer count towards Regeneration.
7. **An imported weight never replaces a recorded one.** A day that already has a weight is left alone.
8. **Calendar rules use exercise type and muscle group.** Cardio is any of the types Endurance, Cardio and HIIT. Exercises without a known muscle group count as Other.
9. **No points for Journal entries** either: a reward would change what athletes write.

## Alternatives considered

- **A 1 to 10 scale:** finer, but people use it inconsistently, and ten labels can't be translated clearly.
- **Ending a fast by itself after 24 hours:** proposed first and turned down by the product owner. It would also record an end that did not happen.
- **Browser push for the reminder:** needs a service worker, keys and a permission prompt for one message.
- **Fasts as a kind of workout:** no new table, but it would tie them to sessions and points (ADR-045 rejects this).

## Consequences

- Two new tables, both in the data export, the erasure and the integrity checks.
- FR-017's adult-only rule for fasting takes effect with this build, and the date of birth setting names it. The notice on Home and Settings (US-24.4-AC02) isn't built yet and will name it too. The own profile says whether the account is an adult, so the app asks for no fasts the server would refuse.
