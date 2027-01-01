# ADR-054: Challenges and age-based access

**Date:** 2026-12-05
**Status:** Accepted
**Author:** FitVibe team (drafted with Claude)
**Cross-References:** FR-016 (Challenges), FR-017 (Age-based access), E23, E24, FR-006 (Gamification), FR-009 (Profile & Settings), FR-011 (Sharing & Community), FR-014 (Profile Measurements), FR-015 (Vibe balance), NFR-002 (Privacy), ADR-034, ADR-041, ADR-042, ADR-048, ADR-049, ADR-052, ADR-053

---

> **Changed by [ADR-080](ADR-080-legal-values-and-texts-in-the-backoffice.md) (2026-12-29):** the adult age is `adult_age_years`, changed on the Legal page of the Backoffice, and no longer in the shared config.

> **Clarified by [ADR-084](./ADR-084-library-nods-calendar-and-live-workout.md) (2026-12-30):** adding an exercise, which is always public, is open to restricted accounts. Bookmarks become nods, which are open to them as well.

## Context

The product owner once designed "during12", a site where people commit to a concrete goal for 12 months, use a community to keep going, and collect rewards on completion. On 2026-12-05 the owner decided that a similar feature belongs in FitVibe, and answered the questions that shape it.

What FitVibe already has:

- **Measurable training data:** completed sets with weight, reps, distance and duration (`exercise_sets`, ADR-042); personal records computed on read (`fetchPersonalRecords`: heaviest weight and most reps per exercise); per-Vibe training impact in the Vibe ledger (ADR-034, ADR-041).
- **Rewards:** points and badges, with badge rules stored as `criteria` in `badge_catalog` (FR-006).
- **Community:** the Home feed, nods, comments, follows, the monthly Billboard and opt-in leaderboards (ADR-048, ADR-053).
- **Bodyweight:** the `weight` measurement (FR-014), hidden from others by default (`show_weight = false`).
- **Age:** `profiles.date_of_birth` is optional at registration, must give an age from 13 to 120 (`security-policy.ts`, `account.minAgeYears`, `account.maxAgeYears`), and is immutable afterwards (`IMMUTABLE_PROFILE_FIELDS` in `users.controller.ts`; FR-009). A user who skipped it at registration can never add it.
- **No fasting log:** the fasting timer (#291) and the other daily-tracking features are parked until a requirement exists (ADR-049).

## Decision

### 1. No money

Challenges carry no cash, no betting and no funding. Rewards are badges. Nothing in a challenge can be bought, paid out or wagered.

### 2. Three kinds of challenge

| Kind            | Meaning                                                   | Example                              |
| --------------- | --------------------------------------------------------- | ------------------------------------ |
| **Total**       | Reach an amount by the end date                           | Cycle 5,000 km in 12 months          |
| **Consistency** | Meet a condition in every day or every week until the end | Fast 18 hours every day for 3 months |
| **Achievement** | Reach a value once before the end date                    | Bench 100 kg; reach 80 kg bodyweight |

"Streak" keeps its existing meaning in FitVibe (training on consecutive days, `streaks.service`); a consistency challenge is the challenge form of a streak.

### 3. Phases

| Phase | Scope                                                                                                                                                                                                                                               |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1     | **Solo fitness challenges.** The three kinds, measured automatically from completed workouts. Private to the owner. Challenge badges                                                                                                                |
| 2     | **Lifestyle challenges.** Fasting challenges, which need a daily-tracking requirement with a fasting log first (ADR-049), and bodyweight achievement challenges from the `weight` measurement. Both adult-only. The first-lifestyle-challenge badge |
| 3     | **Community.** Challenges others can join, visibility beyond private, sharing a completed challenge to the feed, a Billboard section, and opt-in leaderboards per challenge                                                                         |

Age-based access (section 8) doesn't depend on challenges and can ship on its own; it must ship before phase 2. Phases 2 and 3 get their stories and acceptance criteria when they are scheduled. FR-016 is outside the vNext MVP: it isn't part of the core loop. **FR-017 is in the vNext MVP** (v1.1, 2026-12-05): minors may join FitVibe, and the MVP already lets members share publicly (ADR-048), so the age rule has to ship with it.

### 4. Rules that hold in every phase

- **Length:** whole months, from 1 to 12. The challenge ends on the same day of the month `n` months after it starts (the last day of that month if the day doesn't exist). The end date is exclusive.
- **Start:** today or a later date the athlete picks. No backdating; nothing done before the start counts.
- **Locked target:** once created, a challenge can't be changed: not its kind, measure, scope, target or dates. The only action is to abort it.
- **Something the athlete can't already do** (checked when the challenge is created):
  - Achievement: the target must be above the athlete's current best for that measure.
  - Total: the target must be above what the athlete did in the period of the same length that ends at the start.
  - Consistency: the number of days or weeks the challenge requires must be greater than the athlete's best run of the same condition so far.
  - A target that fails the check is refused, and the athlete is shown the value to beat.
- **Missed or aborted:** nothing happens. No points or badges are taken away, nothing is posted, and the challenge simply ends as not completed or aborted.

### 5. What phase 1 measures

A challenge has one scope: one catalogue exercise, or one of the six Vibes. Exercises typed in by name don't qualify, so every challenge is measured against the same exercise each time.

| Kind        | Measure                                   | Scope            |
| ----------- | ----------------------------------------- | ---------------- |
| Total       | Distance                                  | Exercise         |
| Total       | Duration                                  | Exercise or Vibe |
| Total       | Workouts                                  | Exercise or Vibe |
| Total       | Reps                                      | Exercise         |
| Consistency | At least `n` workouts per day or per week | Exercise or Vibe |
| Achievement | Heaviest weight lifted (at least one rep) | Exercise         |
| Achievement | Most reps in one set                      | Exercise         |

- Only completed sets of completed, not deleted workouts count (ADR-042), dated by the workout's completion time, inside the challenge's dates.
- A workout counts toward a Vibe when its impact on that Vibe is at least `CAPABILITY_MIN_RESET_IMPACT` (0.25, ADR-041), so token workouts don't keep a challenge alive.
- Days are UTC calendar days, as for streaks and the Billboard. Weeks are 7-day blocks counted from the start date; a shorter last block must also be met.
- Workouts logged later for a date inside the challenge count, until the challenge closes.
- Progress is computed on read from the training data. Nothing derived is stored while a challenge is open.

### 6. Lifecycle

`active → completed | not_completed | aborted`

- **Completed:** when a completed workout brings a total or an achievement to its target, or meets the last day or week of a consistency challenge with every earlier one met. Completion is recorded with its time and final value, and later edits to workouts don't reopen or revoke it.
- **Not completed:** when the end date plus a grace period for late logging has passed without completion, or, for a consistency challenge, when a day or week has passed that grace period unmet. The grace period comes from shared config (7 days by default).
- **Aborted:** whenever the owner aborts it, after a confirmation. Final.

Completion is checked when a workout is completed, alongside the gamification projection. A challenge that is not completed is settled when it is next read, so no scheduled job is needed.

### 7. Challenge badges

New `badge_catalog` entries, awarded once each, counting only completed challenges:

- First challenge completed (fitness)
- First 12-month challenge completed
- 5, 10 and 25 challenges completed
- First lifestyle challenge completed (phase 2)

The counts and conditions live in each entry's `criteria`, not in code. Every challenge lasts at least a month, so every completed challenge counts. No challenge points are added: training already earns points through its workouts (FR-006).

### 8. Age-based access

- **Adult:** an account whose date of birth gives an age of at least 18, from shared config (`account.adultAgeYears`). The check runs on the server on every gated request, so the gate lifts on the 18th birthday with no change stored.
- **Restricted:** a minor, or an account with no date of birth. Restricted accounts use the rest of the app as usual.
- **Closed to restricted accounts:**
  - Public sharing: any session visibility other than private (followers, link, public), publishing to the feed, share links, sharing a reusable workout publicly (ADR-052), and comments.
  - Phase 2: the fasting tracker, fasting challenges and bodyweight challenges.
- **Still open to restricted accounts:** reading the feed and the Billboard, nods, bookmarks, copying workouts, follows, leaderboard opt-in (ADR-048) and every private feature.
- **Content shared before the gate:** while an account is restricted, everything it already shared (feed items, share links, public workouts, comments) is hidden from others at read time, not deleted. It shows again once the account is an adult.
- **Adding a date of birth:** an account without one can add it once in Settings, with the registration rules (age 13–120, not in the future). After that it is locked for the user, as today.
- **Correcting a date of birth:** only an admin, in the backoffice Users page, with a reason that is required. The audit entry records who, whose account, when and why, but not the dates themselves.
- **Registration:** the app's registration form keeps the date of birth required, as today (`CompleteRegistration.tsx`), and adds a short note saying why it is asked. Only the API and accounts created before the form required it can be without one.

### 8a. Telling users about the age rule (v1.1)

Users are told plainly what the age rule turns off and why, in all five languages. The explanation is a protective policy of FitVibe, not a claim that a law requires it:

- **At registration,** next to the date of birth: FitVibe uses it to keep some features for members aged 18 or over, to protect minors from practices that can harm their health and from sharing personal content publicly.
- **Accounts without a date of birth** see a notice on Home and in Settings until they add one. It lists the features that are turned off (sharing beyond private, share links, sharing workouts publicly, comments; the fasting and bodyweight features once they exist), gives the same reason, and links to adding the date of birth. It can be dismissed for the current session only, so nothing new is stored.
- **At each gated control,** a restricted account sees why the feature isn't available: from age 18, or once a date of birth is added.
- **The privacy notice** states that the date of birth is used to decide which features are open to the account (transparency, GDPR Art. 13). It is updated through the existing legal publications in the backoffice (ADR-035).
- The texts are reviewed for legal wording before release. Whether minors' data needs parental consent in a given country stays a privacy review item (NFR-002).

### 9. Safeguards for lifestyle challenges

- Bodyweight challenges are always private. They never appear on the feed, the Billboard, leaderboards or public profiles, and can't be nodded, in any phase.
- A fasting challenge's daily hours have an upper limit from shared config, set with the daily-tracking requirement in phase 2.
- Nothing in a challenge compares bodies or implies an ideal one (the Vibeform safeguards in FR-015 and the MVP plan apply).

### Details proposed while drafting

The owner decided sections 1–4 and 7–8 in principle. These details were proposed while drafting and are confirmed by approving this ADR's pull request:

- The measures and scopes in section 5, and catalogue exercises only.
- UTC days and 7-day weeks from the start date.
- The 7-day grace period for late logs, and not-completed status settled on read.
- No challenge points, badges only.
- What stays open to restricted accounts (nods, bookmarks, copies, follows, leaderboards), and hiding rather than deleting their earlier shares.
- Sharing a completed challenge to the feed waits for phase 3.

## Consequences

- **Database (phase 1):**
  - A `challenges` table: owner, kind, measure, scope (exercise or Vibe), per-period minimum and period for consistency, target, the baseline value shown at creation, start and end dates, status, closed time and final value, timestamps. Indexed by owner and status.
  - New `badge_catalog` rows.
  - Age-based access needs no new column: it is computed from `profiles.date_of_birth`.
- **Backend:**
  - A `challenges` module (router, service, repository; ADR-013): `POST /api/v1/challenges/preview` returns the value to beat, plus create, list (active or finished), read and abort. There is no update route.
  - The measures reuse the progress and Vibe ledger queries rather than copying them (the tag-based distance split in `points.service` is not reused, because a challenge names its exercise).
  - The completion check runs with the gamification projection, and badge rules gain challenge criteria.
  - Data export, account deletion (DSR) and the integrity checks cover `challenges`.
  - An age policy helper gates the session, feed, comment and workout-sharing routes, plus a set-once date-of-birth route for the user and an audited admin correction route.
  - Feed, Billboard, share-link and public-workout reads leave out content from restricted accounts.
  - OpenAPI updated.
- **Frontend:**
  - A `/challenges` page (active and finished), linked from Insights: a create dialog that shows the value to beat, a detail view with progress and a month-by-month timeline, and abort with a confirmation.
  - The share and comment controls explain the restriction and link to adding a date of birth.
  - The "why we ask" note at registration, and the notice on Home and in Settings for accounts without a date of birth (section 8a).
  - A set-once date-of-birth field in Settings.
  - All five languages, and the accessibility checks.
- **Backoffice:** the Users page shows whether a date of birth is set and whether the account is an adult, and offers the correction dialog with its required reason.
- **Legal:** a privacy notice version that states the purpose of the date of birth, published from the backoffice.
- **Requirements:** FR-016 with E23 and FR-017 with E24 are added. FR-009's immutable-field rule now allows adding a missing date of birth once, plus admin corrections. FR-011 and FR-006 link to the new requirements.
- **Tests:** each kind and measure, including boundaries at the start, the end and the grace period; the history check; locked targets; abort; badge counting; owner-only access; age computed at the 18th birthday; every gated route refused for minors and for accounts without a birth date; earlier shares hidden and shown again; set-once and admin correction with an audit entry; export and erasure.

## Alternatives Considered

| Option                                          | Description                                        | Reason Rejected                                                                                               |
| ----------------------------------------------- | -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Reward points that can be cashed out (during12) | Points convertible to money, with bets and funding | Payments, gambling law and identity checks; conflicts with FR-006's bounded, hidden scoring; owner dropped it |
| Always 12 months                                | One fixed length                                   | The owner wants both short and 12-month challenges                                                            |
| Editable targets                                | Let athletes change a running challenge            | Lowering a target would make badges easy to earn; the owner chose abort only                                  |
| Groups in the first version                     | Joinable challenges from the start                 | Heavy for an early release; the owner moved them to phase 3                                                   |
| Age gate on challenges only                     | Leave sharing open to minors                       | The owner closed public sharing and the feed's posting features to restricted accounts                        |
| Treat a missing birth date as adult             | Gate only accounts known to be minors              | The gate could be skipped by leaving the date out; the owner chose to restrict those accounts                 |
| Delete earlier shares of restricted accounts    | Remove existing public content when the gate ships | Not reversible; hiding at read time restores it once the account is an adult                                  |

## References

- `apps/backend/src/config/security-policy.ts` (`account.minAgeYears`, `account.maxAgeYears`)
- `apps/backend/src/modules/users/users.controller.ts` (`IMMUTABLE_PROFILE_FIELDS`)
- `apps/backend/src/modules/progress/progress.repository.ts` (`fetchPersonalRecords`)
- `apps/backend/src/modules/points/vibe-capability.ts` (`CAPABILITY_MIN_RESET_IMPACT`)
- `apps/backend/src/db/migrations/202608310009_create_gamification.ts` (`badge_catalog`)
- `packages/types/src/contracts.d.ts` (`SessionVisibility`)
- The during12 requirements blueprint (owner's own document, not in the repository)

## Status Log

| Version | Date       | Change                                                                                                                                 | Author                     |
| ------- | ---------- | -------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- |
| v1.0    | 2026-12-05 | Accepted                                                                                                                               | FitVibe team (with Claude) |
| v1.1    | 2026-12-05 | FR-017 moves into the vNext MVP; telling users about the age rule (section 8a); the registration form keeps the date of birth required | FitVibe team (with Claude) |
