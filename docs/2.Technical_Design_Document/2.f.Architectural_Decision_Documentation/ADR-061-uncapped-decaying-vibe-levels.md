# ADR-061: Vibe levels start at 0, have no upper limit and decay with rest

**Date:** 2026-12-22
**Status:** Proposed
**Author:** FitVibe team (drafted with Claude)
**Cross-References:** ADR-034 (progression rating), ADR-041 (capability and detraining), FR-006, FR-015, Issues #348, #702, MVP plan decision D7

---

## Context

The Dashboard needs a level and points for each Vibe (#702). The stored level (ADR-034) starts at 1,000 and stays between 100 and 3,000. It reads like a rating, which the MVP safeguards rule out, and it hits a ceiling.

On 22 December 2026 the product owner decided: levels run from 0 to unlimited, an athlete can keep gaining, and decay is what makes a high level hard to reach.

ADR-041 already has a value with these properties: retained training volume that decays with rest, softened by experience.

## Decision

1. **The level athletes see is `V · Retention(E, R) · ln(E + e)`**, folded from the same Vibe ledger as capability. V, E, R, the half-lives, the 0.25 minimum impact that resets the rest clock, and the 15 % floor are ADR-041's.
2. **The multiplier is `ln(E + e)`, not capability's `ln(E + 1)`.** It starts at 1, so a first full workout is worth one level straight away instead of 0.
3. **Points per Vibe are the lifetime sum** of the points its workouts earned. They never decay. Together, points record effort and the level records what the athlete is holding.
4. **One level everywhere.** `GET /points/vibes` (Dashboard), `GET /progress/vibe-balance` (Insights) and `GET /sessions/:id/vibe-changes` (session page) all read it through `vibe-state.service.ts`. The frontend writes it with one decimal through `lib/vibes/level.ts`.
5. **ADR-034's rating stays internal.** It still sets the points a workout earns and the Vibeform's level input. It is no longer shown.

## Consequences

- Nothing new is stored, no migration is needed, and a gamification rebuild leaves levels unchanged.
- Athletes see different numbers from before: about 1,000 for everyone becomes a number that starts at 0.
- With steady training a level keeps rising but ever more slowly, because volume lost to rest grows with volume held.
- A session's change is the level when it was completed, with and without that session.
- This amends ADR-041's scope note (capability drove only the Vibeform and Vibe balance) and FR-015.

## Open for review

The product owner set the range and the role of decay. The formula and its scale (one full workout is one level at the start) are this ADR's proposal.

## Alternatives considered

| Option                                     | Why not                                                   |
| ------------------------------------------ | --------------------------------------------------------- |
| Show the stored level, or divide it by 100 | Capped, starts at 10 for everyone, and reads as a rating  |
| Lift the cap on the stored rating          | Changes the points formula and needs a full recalculation |
| Let points decay                           | Points are a record of work done; leaderboards rank them  |
