# FR-016 — Challenges

---

**Requirement ID**: FR-016  
**Type**: Functional Requirement  
**Title**: Challenges  
**Status**: Open  
**Priority**: Medium  
**Gate**: SILVER  
**Owner**: ENG/UX  
**Created**: 2026-12-05  
**Updated**: 2026-12-05

> **Outside the vNext MVP.** Specified on 2026-12-05 (ADR-054). Not part of the core loop; scheduled after the MVP release.

---

## Executive Summary

FitVibe shall let athletes set themselves a concrete goal for one to twelve months and follow it until they reach it, miss it or abort it. Progress is measured from the training they already log, and completed challenges earn badges.

## Business Context

- **Business Objective**: Give athletes a longer horizon than a single workout or week, with a goal they choose and can't quietly lower.
- **Target Users**: Authenticated athletes; lifestyle challenges only for adults (FR-017).
- **Scope Boundary**: Phase 1 is solo fitness challenges. Lifestyle challenges (phase 2) and community challenges (phase 3) are described here so phase 1 doesn't block them; their stories are written when they are scheduled.

## Traceability

- **PRD Reference**: PRD §4 FR-9 Challenges
- **TDD Reference**: ADR-054

## Functional Requirements

### Kinds of challenge

- **Total:** reach an amount by the end date.
- **Consistency:** meet a condition in every day or every week until the end date.
- **Achievement:** reach a value once before the end date.

### Measures and scope (phase 1)

- A challenge measures one catalogue exercise or one of the six Vibes, with the measures listed in ADR-054 §5: distance, duration, workouts and reps for totals; at least `n` workouts per day or week for consistency; heaviest weight and most reps in one set for achievements.
- Only completed sets of completed workouts inside the challenge's dates count. A workout counts toward a Vibe only when its impact on that Vibe is at least the ADR-041 token-session threshold.
- Days are UTC calendar days; weeks are 7-day blocks from the start date.

### Creating a challenge

- Length in whole months, from 1 to 12; start today or later, never earlier.
- The target must be something the athlete can't already do: above the current best (achievement), above the amount in the same-length period before the start (total), or longer than the best run of the same condition (consistency). The athlete sees the value to beat before saving.
- A challenge can't be changed once created; it can only be aborted.

### Following a challenge

- Active and finished challenges, each with its progress, time left and a month-by-month timeline.
- Progress is computed from training data on read, including workouts logged later for dates inside the challenge, until it closes.

### Finishing

- Completed as soon as the target is reached (or the last day or week of a consistency challenge is met with every earlier one met); recorded and never revoked.
- Not completed after the end date, or after a missed day or week, plus a grace period for late logging from shared config. Nothing is taken away or posted.
- Aborted whenever the owner chooses, after a confirmation.

### Badges

- First challenge completed (fitness), first 12-month challenge completed, and 5, 10 and 25 challenges completed; first lifestyle challenge completed in phase 2. Only completed challenges count. Conditions live in `badge_catalog` criteria.

### Privacy

- Phase 1 challenges are visible only to their owner.
- Challenges are part of the data export and are erased with the account.

### Phase 2: lifestyle challenges

- Fasting challenges (consistency, hours fasted per day), after a daily-tracking requirement adds a fasting log (ADR-049), with an upper limit on daily hours from config.
- Bodyweight achievement challenges from the `weight` measurement (FR-014), always private: never on the feed, the Billboard, leaderboards or public profiles.
- Both are adult-only (FR-017).

### Phase 3: community challenges

- Challenges others can join, visibility beyond private, sharing a completed challenge to the feed, a Billboard section and opt-in leaderboards per challenge.

## Non-Goals

- No money: no cash-out, betting or funding.
- No challenge points; workouts already earn points (FR-006).
- No editing a running challenge.
- No penalties for missing or aborting.

## Related Epic

- [E23: Challenges](../b.Epics/E23-challenges.md)

## Dependencies

- [FR-005: Logging & Import](./FR-005-logging-and-import.md) (completed workouts)
- [FR-006: Gamification](./FR-006-gamification.md) (badges, the gamification projection)
- [FR-007: Analytics & Export](./FR-007-analytics-and-export.md) (personal records, Insights)
- [FR-015: Vibe Balance](./FR-015-vibe-balance.md) (the Vibe ledger)
- [FR-017: Age-based Access](./FR-017-age-based-access.md) (phase 2)
- [NFR-002: Privacy](./NFR-002-privacy.md), [NFR-004: Accessibility](./NFR-004-a11y.md), [NFR-006: Internationalization](./NFR-006-i18n.md)
- ADR-041, ADR-042, ADR-049, ADR-054

## Success Criteria (SILVER, phase 1)

| Criterion                                                                       | Evidence                                 |
| ------------------------------------------------------------------------------- | ---------------------------------------- |
| Each kind and measure is created, measured and closed as specified              | US-23.1–US-23.3 acceptance criteria      |
| A target the athlete can already reach is refused, with the value to beat shown | US-23.1-AC03                             |
| A running challenge can't be changed, only aborted                              | US-23.1-AC04, US-23.3-AC03               |
| Challenge badges count only completed challenges                                | US-23.4-AC01, US-23.4-AC02               |
| Challenges are owner-only, exported and erased with the account                 | US-23.2-AC03, US-23.5-AC01, US-23.5-AC02 |

---

**Last Updated**: 2026-12-05  
**Next Review**: when phase 2 or phase 3 is scheduled
