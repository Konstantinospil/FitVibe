# US-1.1-AC03: Immutable Fields Protection

---

**AC ID**: US-1.1-AC03  
**Story ID**: [US-1.1](../d.User_stories/US-1.1-profile-editing.md)  
**Status**: Verified  
**Priority**: Medium  
**Test Method**: API negative  
**Created**: 2025-01-21  
**Updated**: 2025-12-14  
**Completed**: 2025-12-14

---

## Criterion

Immutable fields (date_of_birth, gender) cannot be modified; attempts return 403 Forbidden with error code E.USER.IMMUTABLE_FIELD.

**SMART Criteria Checklist**:

- **Specific**: Clear fields that cannot be modified and error response
- **Measurable**: 403 status code with specific error code
- **Achievable**: Standard protection pattern
- **Relevant**: Prevents unauthorized data modification
- **Time-bound**: N/A

## Test Method

API negative tests verify immutable field protection.

## Evidence Required

- `tests/backend/integration/profile-editing.integration.test.ts`: "should reject immutable profile fields with the required error code"

## Verification

Verified on 2026-12-28 against [CI run 52328258659](https://github.com/Konstantinospil/FitVibe/actions/runs/52328258659) (pull request #809 at `d22f8cbd`, all jobs green), with the tests named above.

## Related Artifacts

- **Story**: [US-1.1](../d.User_stories/US-1.1-profile-editing.md)
- **Epic**: [E1](../b.Epics/E1-profile-and-settings.md)
- **Requirement**: [FR-009](../a.Requirements/FR-009-profile-and-settings.md)
- **PRD Reference**: PRD §Profile & Settings
- **TDD Reference**: TDD §Profile & Settings

---

**Last Updated**: 2026-12-28
