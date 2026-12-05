# FR-017 — Age-based Access

---

**Requirement ID**: FR-017  
**Type**: Functional Requirement  
**Title**: Age-based Access  
**Status**: Open  
**Priority**: High  
**Gate**: SILVER  
**Owner**: ENG  
**Created**: 2026-12-05  
**Updated**: 2026-12-05

> **Outside the vNext MVP** (ADR-054). It doesn't depend on challenges and can ship on its own; it must ship before the adult-only features of FR-016 phase 2.

---

## Executive Summary

FitVibe shall open some features only to adults. Minors and accounts without a date of birth keep the rest of the app, but can't share publicly, comment, or use the fasting and bodyweight features.

## Business Context

- **Business Objective**: Let minors use FitVibe safely, and keep features linked to disordered eating away from them.
- **Target Users**: All authenticated users; admins for corrections.
- **Scope Boundary**: Registration still accepts an account without a date of birth (FR-001). Age is computed, never stored separately.

## Traceability

- **PRD Reference**: PRD §4 FR-10 Age-based Access
- **TDD Reference**: ADR-054 §8

## Functional Requirements

### Adult and restricted accounts

- An account is an **adult** when its date of birth gives an age of at least `account.adultAgeYears` (18) from shared config, computed on the server for each gated request.
- Every other account is **restricted**: a minor, or an account with no date of birth.

### Closed to restricted accounts

- Any session visibility other than private, publishing to the feed, share links, sharing a reusable workout publicly, and comments.
- The fasting tracker, fasting challenges and bodyweight challenges (FR-016 phase 2).

### Open to restricted accounts

- Everything else, including reading the feed and the Billboard, nods, bookmarks, copying workouts, follows and leaderboard opt-in.

### Content shared before the gate

- While an account is restricted, what it already shared is hidden from others at read time and kept. It shows again when the account becomes an adult.

### Date of birth

- An account without a date of birth can add it once, with the registration rules (age 13–120, not in the future). After that only an admin can change it.
- Admins correct a date of birth in the backoffice with a reason that is required. The audit entry records the actor, the account, the time and the reason, not the dates.

## Non-Goals

- No identity or age verification beyond the date the user gives.
- No parental consent flow; whether one is needed for minors' data per country is a privacy review item under NFR-002.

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
| Admin corrections need a reason and are audited without the dates             | US-24.3-AC01, US-24.3-AC02 |

---

**Last Updated**: 2026-12-05  
**Next Review**: when FR-016 phase 2 is scheduled
