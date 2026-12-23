# ADR-061: The Vibe level is capability: from 0, no upper limit, decaying with rest

**Date:** 2026-12-22
**Status:** Accepted (2026-12-23)
**Author:** FitVibe team (drafted with Claude)
**Cross-References:** ADR-034 (progression rating), ADR-041 (capability and detraining), FR-006, FR-015, Issues #348, #702, MVP plan decision D7

---

## Context

The Dashboard needs a level and points for each Vibe (#702). The stored level (ADR-034) starts at 1,000 and stays between 100 and 3,000. It reads like a rating, which the MVP safeguards rule out, and it hits a ceiling.

On 22 December 2026 the product owner decided that levels run from 0 to unlimited, and that decay is what makes a high level hard to reach. On 23 December they asked for the formula to follow the earlier discussions.

Those discussions already hold it. On 26 November the product owner gave the capability formula, which ADR-041 accepted and calibrated on 29 November. ADR-041 kept it away from levels so that levels could stand for lifetime achievement. Lifetime points now do that job.

## Decision

1. **The level athletes see is ADR-041's capability, unchanged:**

   ```
   level = V · ln(E + 1) · exp(−k0 / ln(E + e) · R^1.5)
   ```

   It keeps the decay on stored volume, the half-life per Vibe, the 0.25 minimum impact that resets the rest clock, and the floor of 15 % of the athlete's own peak. There is no second level formula.

2. **Points per Vibe are the lifetime sum** of the points its workouts earned. They never decay. Points record the work done; the level records what the athlete is holding.
3. **One level everywhere.** `GET /points/vibes` (Dashboard), `GET /progress/vibe-balance` (Insights) and `GET /sessions/:id/vibe-changes` (session page) read it through `vibe-state.service.ts`. The frontend writes it with one decimal through `lib/vibes/level.ts`.
4. **ADR-034's rating stays internal.** It still sets the points a workout earns and the Vibeform's `level × form` input. It is no longer shown.

## What it looks like

Three workouts a week at 0.8 impact:

| Vibe      | 1 week | 1 month | 1 year | 3 years | 10 years |
| --------- | ------ | ------- | ------ | ------- | -------- |
| Strength  | 6.5    | 33      | 505    | 1,127   | 1,834    |
| Endurance | 6.2    | 30      | 271    | 428     | 600      |

Resting after that first year of strength: 420 after four weeks, 297 after eight, and 76 (the floor) after six months.

## Consequences

- Nothing new is stored, no migration is needed, and a gamification rebuild leaves levels unchanged.
- **A Vibe's first workout shows level 0 that day**, because `ln(0 + 1) = 0`. The level appears from the next day; points show at once.
- Levels in different Vibes are not comparable one to one: a fast-decaying Vibe such as Endurance settles lower for the same training.
- A session's change is the level when it was completed, with and without that session.
- This amends ADR-041 §7 (capability drove only the Vibeform and Vibe balance) and FR-015.

## Alternatives considered

| Option                                                                                         | Why not                                                                                           |
| ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `ln(E + e)` instead of `ln(E + 1)`, so a first workout counts at once (this ADR's first draft) | A second curve next to capability that nobody had decided; the two agree within 2 % after a month |
| Show the stored level, or divide it by 100                                                     | Capped, starts at 10 for everyone, and reads as a rating                                          |
| Lift the cap on the stored rating                                                              | Changes the points formula and needs a full recalculation                                         |
| Let points decay                                                                               | Points are a record of work done; leaderboards rank them                                          |
