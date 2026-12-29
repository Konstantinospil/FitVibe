# ADR-041: Vibe capability and detraining model for the Vibeform

**Date:** 2026-11-26
**Status:** Accepted (2026-11-29, with the calibration and amendments below)
**Author:** FitVibe team (drafted with Claude)
**Cross-References:** FR-015 (Vibe balance), Issue #700, ADR-034 (endogenous Vibe progression), Issue #271 (mount Vibeform), Issue #348 (Dashboard and Vibeform), Issue #353 (fitness benchmark research), `apps/backend/src/modules/vibeforms/`, `apps/backend/src/modules/points/vibe-level.service.ts`

---

## Context

The Vibeform is meant to be both an identity and a mirror. The athlete chooses a base form, and their current training state shapes it, both as they train and as they stop training.

Today the six Vibe inputs to the Vibeform are the ADR-034 Vibe levels, normalised as `(L − 100) / 2900`. The regional body loads fade, using a 12-week window and a 42-day half-life (`VIBEFORM_CALCULATION_VERSION = "2"`).

Levels are bounded to 100–3,000. They already decay slowly: `jobs/services/vibe-level-decay.service.ts` runs during every gamification reconciliation (`reconcileGamificationProjection`). A Vibe whose level has not changed for at least a day loses one level per idle day, at most 50 per run and never below 100. A global `vibe-level.decay` job handler existed too, but nothing scheduled it; it was removed on 2026-12-28 (ADR-037). Because reconciliation runs after completed sessions, an athlete who stops using the app loses nothing until they come back. Even then the loss is at most 50 of the 2,900-level range per run, so the Vibeform can barely show detraining.

Points, Vibe levels and leaderboards represent lifetime achievement. Making them decay would punish holidays, illness and injury, so detraining needs its own quantity.

## Decision

### 1. A per-Vibe capability with experience-softened decay

For each athlete and each Vibe _v_, capability is:

```
Retention(E, R) = exp( − k0_v / ln(E + e) · R^p )        p = 1.5
C               = V · ln(E + 1) · Retention(E, R)
```

| Symbol | Meaning                                                                  |
| ------ | ------------------------------------------------------------------------ |
| V      | Stored training volume on the Vibe (see 2)                               |
| E      | Experience: days since the athlete's first session that trained the Vibe |
| R      | Rest: days since the last session that trained the Vibe                  |
| k0_v   | Decay factor for the Vibe (see 5)                                        |
| p      | 1.5, so the decay starts slowly and speeds up as the rest gets longer    |

More experience softens the decay, but only logarithmically.

### 2. Decay applies to the stored volume

Lost capability has to be rebuilt; one session after a long break does not restore it. The calculation runs at read time, with no scheduled job:

- **Per athlete and Vibe:** `V`, `first_trained_at`, `last_trained_at`, `peak_capability`.
- **On read:** `V_now = V · Retention(E, R)`, then `C = V_now · ln(E + 1)`.
- **On a session that trains the Vibe:** `V ← V · Retention(E, R) + session_volume`. Then `last_trained_at ← session time` and `peak_capability ← max(peak_capability, C)`.

A long gap therefore gives the same result whether it is read once or many times.

**Amendment (accepted):** nothing is stored. The four values are folded on every read from the athlete's active `vibe_level_changes` rows (`listActiveVibeLedger`), oldest first, each dated by its session's `completed_at`. The ledger is already rebuilt from session history by the gamification projection, so there is no new table, no backfill and nothing to keep in sync after a recalibration. The fold is linear in the athlete's completed sessions; if that becomes slow, a cached state per Vibe can be added without changing results.

### 3. A floor relative to the athlete's own peak

The capability used for display is `max(C, 0.15 · peak_capability)`. After a long break, an experienced athlete stays ahead of a beginner, and nobody drops to zero.

### 4. Form is relative to the athlete's own peak, with a starter peak

```
form_v = max(C, 0.15 · peak_capability) / max(peak_capability, starter_peak_v)     ∈ [0, 1]
```

`starter_peak_v` is a fixed baseline per Vibe, so a first session does not show full form.

### 5. k0 is set per Vibe

Structural Vibes (for example Strength) get a slower decay than metabolic ones (for example Endurance). Every exercise that trains a Vibe uses that Vibe's k0, whatever the sport.

### 6. The Vibeform input is level × form

Form alone would put every trained Vibe at 1.0, and an endurance athlete and a strength athlete would look the same. The six inputs to the Vibeform are therefore:

```
input_v = N(level_v) · form_v        N(L) = (L − 100) / 2900, clamped to [0, 1]
```

The ADR-034 levels keep the athlete's specialisation visible. Form shrinks that shape while the athlete isn't training. Vibe balance may show form per Vibe next to the levels.

### 7. Scope

- Capability and form drive only the Vibeform and Vibe balance.
- Points, Vibe levels (including the existing slow level decay), the below-average balance bonus, badges and leaderboards stay as they are.
- Because `input_v = N(level_v) · form_v`, detraining reaches the Vibeform through both factors: the slow level decay and the much faster form decay. The level decay is small (at most 50 levels per reconciliation), so form dominates. Whether the level decay should remain once capability exists is a separate decision.
- The frontend never calculates capability; it reads it from `GET /api/v1/vibeforms/me`.
- The change ships as `VIBEFORM_CALCULATION_VERSION = "3"`.

### 8. Token sessions

With p = 1.5, the decay restarts slowly after every session. A near-empty session every two weeks would keep about 20 % of capability after six months, against about 0.3 % for stopping completely.

**Amendment (accepted):** a session restarts R for a Vibe only when its impact on that Vibe is at least `CAPABILITY_MIN_RESET_IMPACT` = 0.25; a smaller one adds its volume but leaves the rest clock running. The threshold is absolute rather than a share of the stored volume, because V grows with a lifetime of training and a share-based rule would stop every session of a veteran from resetting R.

## Calibration (accepted 2026-11-29)

All values are named constants in `apps/backend/src/modules/points/vibe-capability.ts`.

| Parameter      | Value                                                                                                                                                                                                                    |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Volume unit    | The session's stored impact on the Vibe, `domain_impact` (0–1). Vibe points were rejected: they shrink as levels rise and include the below-average balance bonus, so a steady advanced athlete would appear to detrain. |
| k0_v           | Derived from a half-life `H_v`, the days off after which an athlete with 30 days of experience keeps 50 %: `k0 = ln 2 · ln(30 + e) / H^1.5`.                                                                             |
| H_v (days)     | Strength 45 (k0 ≈ 0.0080), Agility 35 (0.0117), Endurance 21 (0.0251), Explosivity 30 (0.0147, the reference), Intelligence 60 (0.0052), Regeneration 14 (0.0462).                                                       |
| starter_peak_v | The same for every Vibe, because impact is already normalised: 8 full sessions in the first 30 days, `8 · ln 31 ≈ 27.5`.                                                                                                 |
| Floor          | 15 % of the athlete's own peak.                                                                                                                                                                                          |
| Min reset      | 0.25 impact (§8).                                                                                                                                                                                                        |

Worked example (strength, three sessions a week at 0.8 impact for 12 weeks): form 100 % at the end, 97 % after a week off, 80 % after four weeks, 54 % after eight, and the 15 % floor after six months. Token sessions of 0.125 impact every two weeks change none of these.

Reference retention with k0 = 0.0147 and no floor:

| Experience | 1 week off | 4 weeks | 8 weeks | 26 weeks |
| ---------- | ---------- | ------- | ------- | -------- |
| 1 month    | 93 %       | 59 %    | 25 %    | 0 %      |
| 1 year     | 96 %       | 69 %    | 36 %    | 0 %      |
| 3 years    | 96 %       | 73 %    | 42 %    | 1 %      |

## Consequences

- **Detraining is visible:** the Vibeform shows it without touching lifetime achievements.
- **Recomputable state:** the per-Vibe state comes from completed sessions alone, so it can be rebuilt from history for existing athletes and after any recalibration.
- **No validated benchmark:** capability is a training-derived estimate, not a measured capability. Benchmarks remain with #353, and the UI must not present capability as a test result.
- **No migration:** the state is folded from the existing Vibe ledger at read time (§2 amendment).
- **Ledger correctness matters more:** `/progress/vibes` previously counted superseded rows by their insert time, so a gamification rebuild double-counted points into the rebuild month. It now reads active rows dated by the session, like the capability fold.

## Alternatives considered

- **Divide levels by `ln(days since joining)`:** rejected. It shrinks every athlete's levels over time, even those who train daily, and is undefined on day 1.
- **Decaying ADR-034 levels:** rejected. It would punish breaks in points and leaderboards.
- **A stateless formula that recomputes from R only:** rejected. One session after a long break restores full capability.
- **p = 1 (plain exponential):** timing couldn't be gamed, but early detraining would be too steep and late detraining too flat for the intended curve.
