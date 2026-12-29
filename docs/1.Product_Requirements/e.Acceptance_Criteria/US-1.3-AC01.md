# US-1.3-AC01: Profile Unit Test Coverage

---

**AC ID**: US-1.3-AC01
**Story ID**: [US-1.3](../d.User_stories/US-1.3-profile-testing.md)
**Status**: Verified
**Priority**: Medium
**Test Method**: Unit
**Created**: 2025-01-21
**Updated**: 2025-12-14
**Completed**: 2025-12-14

---

## Criterion

Unit tests cover profile field validation, immutable field protection, and weight unit conversion with ≥90% code coverage.

**SMART Criteria Checklist**:

- **Specific**: Clear test coverage areas and coverage target
- **Measurable**: ≥90% code coverage
- **Achievable**: Realistic coverage target
- **Relevant**: Ensures code quality and reliability
- **Time-bound**: N/A

## Test Method

Unit tests verify business logic coverage.

## Evidence Required

- `tests/backend/modules/users/users.service.test.ts`: "should convert weight from lb to kg"
- `tests/backend/modules/users/users.controller.test.ts`: "should reject immutable profile fields with 403"; "should return 422 for an invalid profile body"

## Verification

Verified on 2026-12-28 against [CI run 52328258659](https://github.com/Konstantinospil/FitVibe/actions/runs/52328258659) (pull request #809 at `d22f8cbd`, all jobs green), with the tests named above. The users module had 93.8 % line coverage when it was measured on 27 December 2026.

## Related Artifacts

- **Story**: [US-1.3](../d.User_stories/US-1.3-profile-testing.md)
- **Epic**: [E1](../b.Epics/E1-profile-and-settings.md)
- **Requirement**: [FR-009](../a.Requirements/FR-009-profile-and-settings.md)
- **PRD Reference**: PRD §Profile & Settings
- **TDD Reference**: TDD §Profile & Settings

---

**Last Updated**: 2026-12-28
