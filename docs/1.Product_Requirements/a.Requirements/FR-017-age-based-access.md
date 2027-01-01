# FR-017 — Age-based Access

---

**Requirement ID**: FR-017  
**Type**: Functional Requirement  
**Title**: Age-based Access  
**Status**: Progressing  
**Priority**: High  
**Gate**: SILVER  
**Owner**: ENG  
**Created**: 2026-12-05  
**Updated**: 2026-12-30

> **In the vNext MVP** (moved on 2026-12-05, ADR-054 v1.1). Minors may join, and the MVP already lets members share publicly, so the age rule ships with it. The fasting and bodyweight parts apply when FR-016 phase 2 is built.

---

## Executive Summary

FitVibe shall open some features only to adults. Minors and accounts without a date of birth keep the rest of the app, but can't share publicly, comment, or use the fasting and bodyweight features.

## Business Context

- **Business Objective**: Let minors use FitVibe safely, and keep features linked to disordered eating away from them.
- **Target Users**: All authenticated users; admins for corrections.
- **Scope Boundary**: The app's registration form keeps the date of birth required; only the API and older accounts can be without one (FR-001). Age is computed, never stored separately.

## Traceability

- **PRD Reference**: PRD §4 FR-10 Age-based Access
- **TDD Reference**: ADR-054 §8

## Functional Requirements

### Adult and restricted accounts

- An account is an **adult** when its date of birth gives an age of at least `adult_age_years` (18 at the start, changed on the Legal page of the Backoffice, ADR-080), computed on the server for each gated request.
- Every other account is **restricted**: a minor, or an account with no date of birth.

### Closed to restricted accounts

- Any session visibility other than private, publishing to the feed, share links, sharing a reusable workout publicly, and comments.
- The fasting tracker, fasting challenges and bodyweight challenges (FR-016 phase 2).

### From the age of consent, with a date of birth

- The Journal and the weight import need explicit consent, which an account can give from `tracking_consent_age_years` (13 at the start). An account without a date of birth has to add it first (FR-018, ADR-068).

### When an age is raised

- Existing accounts below a raised age are paused, not deleted: they can read, export and delete, but add nothing new until they are old enough (US-19.4-AC03).

### Open to restricted accounts

- Everything else, including reading the feed and the Billboard, nods, bookmarks, copying workouts, follows and leaderboard opt-in.
- Adding exercises, which are always public (ADR-084). An exercise describes a movement, not a person. Photos on exercises stay closed.

### Content shared before the gate

- While an account is restricted, what it already shared is hidden from others at read time and kept. It shows again when the account becomes an adult.

### Date of birth

- An account without a date of birth can add it once, with the registration rules (from the minimum age, 13 at the start, to 120, not in the future). After that only an admin can change it.
- Admins correct a date of birth in the backoffice with a reason that is required. The audit entry records the actor, the account, the time and the reason, not the dates.

### Telling users

- **At registration:** a note next to the date of birth says why it is asked: FitVibe keeps some features for members aged 18 or over, to protect minors from practices that can harm their health and from sharing personal content publicly.
- **Accounts without a date of birth:** a notice on Home and in Settings, until a date of birth is added, says which features are turned off and why, and links to adding it. It can be dismissed for the current session.
- **Gated controls:** each says why it isn't available (from age 18, or once a date of birth is added).
- **Privacy notice:** states that the date of birth decides which features are open to the account.
- The wording presents a protective policy of FitVibe, not a legal obligation, and is reviewed for legal wording before release.

## Non-Goals

- No identity or age verification beyond the date the user gives.
- No parental consent flow. The consent age of 13 is the owner's decision (ADR-068); whether athletes under 16 need a parent's consent in Germany is a legal review item under NFR-002, to settle before the release to `main`.

## Related Epic

- [E24: Age-based Access](../b.Epics/E24-age-based-access.md)

## Dependencies

- [FR-001: User Registration](./FR-001-user-registration.md), [FR-009: Profile & Settings](./FR-009-profile-and-settings.md) (date of birth)
- [FR-008: Admin & RBAC](./FR-008-admin-and-rbac.md) (backoffice, audit log)
- [FR-011: Sharing & Community](./FR-011-sharing-and-community.md) (gated sharing and comments)
- [NFR-002: Privacy](./NFR-002-privacy.md)
- ADR-052, ADR-053, ADR-054

## Success Criteria (SILVER)

| Criterion                                                                     | Evidence                   |
| ----------------------------------------------------------------------------- | -------------------------- |
| A missing date of birth can be added once, then only an admin can change it   | US-24.1-AC01, US-24.1-AC02 |
| Adult status is computed on the server and lifts on the 18th birthday         | US-24.2-AC01               |
| Every gated action is refused for minors and accounts without a date of birth | US-24.2-AC02               |
| Earlier shares of restricted accounts are hidden and shown again at adulthood | US-24.2-AC03               |
| The UI explains the restriction in all five languages                         | US-24.2-AC04               |
| Registration says why the date of birth is asked                              | US-24.4-AC01               |
| Accounts without a date of birth are told what is off and why                 | US-24.4-AC02               |
| The privacy notice states what the date of birth is used for                  | US-24.4-AC03               |
| Admin corrections need a reason and are audited without the dates             | US-24.3-AC01, US-24.3-AC02 |

---

**Last Updated**: 2026-12-30  
**Next Review**: before the vNext release gate, and when FR-016 phase 2 is scheduled
