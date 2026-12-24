# ADR-065: Daily tracking — Journal, weight import, fasting and calendar

**Date:** 2026-12-24
**Status:** Proposed
**Author:** FitVibe team (drafted with Claude)
**Cross-References:** FR-018, E25, ADR-063 (scope), ADR-054 §8 (adults only), ADR-049, ADR-045 (intake), issues #291, #292, #293

---

## Context

ADR-063 brought the Journal, the fasting tracker and the calendar modes back into Milestone 2, with a requirement first. The issues leave several points open that change what gets built.

## Decision

1. **Scales of 1 to 5** for mood, stress and sleep quality, with fixed labels, all optional. A higher number is better for mood and sleep and worse for stress; every screen shows the label, not only the number.
2. **A Journal day is a date, not a time.** `journal_entries` is unique on `(user_id, entry_date)`. The device names the day.
3. **Fasts are intervals in their own table** (`fasts`, start and end with time zone), separate from sessions and intake. A partial unique index allows one running fast per athlete; overlaps are refused in the same transaction, with the athlete's row locked.
4. **A fast lasts at most 24 hours.** The limit is computed when a fast is read or a new one starts, so no job is needed to close it. FR-016 phase 2 uses the same limit.
5. **No rewards for fasting:** no points, badges, streaks or goals.
6. **The catalogue exercise "Intermittent Fasting Window" is archived.** Every athlete, minors included, can log it today and earns Regeneration points, which contradicts FR-017 and point 5. Workouts that already contain it stay as they are.
7. **An imported weight never replaces a recorded one.** A day that already has a weight is left alone.
8. **Calendar rules use exercise type and muscle group.** Cardio is the type Endurance. Exercises without a known muscle group count as Other.
9. **No points for Journal entries** either: a reward would change what athletes write.

## Alternatives considered

- **A 1 to 10 scale:** finer, but people use it inconsistently, and ten labels can't be translated clearly.
- **No fasting limit, or a warning only:** simpler, but ADR-054 asks for a limit, and an app that keeps counting for days encourages what FR-017 wants to prevent.
- **Fasts as a kind of workout:** no new table, but it would tie them to sessions and points (ADR-045 rejects this).

## Consequences

- Two new tables, both in the data export, the erasure and the integrity checks.
- FR-017's adult-only rule for fasting takes effect with this build, and the notice for accounts without a date of birth names fasting (US-24.4-AC02).
- Nothing is built until this ADR and FR-018 are accepted.
