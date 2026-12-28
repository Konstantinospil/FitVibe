# US-1.1-AC02: Profile Field Validation

---

**AC ID**: US-1.1-AC02  
**Story ID**: [US-1.1](../d.User_stories/US-1.1-profile-editing.md)  
**Status**: Verified  
**Priority**: Medium  
**Test Method**: Unit + API negative  
**Created**: 2025-01-21  
**Updated**: 2025-12-14  
**Completed**: 2025-12-14

---

## Criterion

Profile field validation: alias max 32 chars, weight range 20-400 kg (or equivalent in lbs), fitness level enum (beginner/intermediate/advanced/elite), training frequency enum (rarely/1_2_per_week/3_4_per_week/5_plus_per_week). Invalid values rejected with 422 and clear error messages.

**SMART Criteria Checklist**:

- **Specific**: Clear validation rules for each field
- **Measurable**: 422 status code for invalid values
- **Achievable**: Standard validation pattern
- **Relevant**: Prevents invalid data entry
- **Time-bound**: N/A

## Test Method

Unit tests for validation logic and API negative tests for error responses.

## Evidence Required

- `tests/backend/integration/profile-editing.integration.test.ts`: "should reject invalid alias format and aliases longer than 32 characters"; "should reject weight outside valid kg-equivalent range"; "should reject invalid fitness level"; "should reject invalid training frequency"

## Verification

Verified on 2026-12-28 against [CI run 52328258659](https://github.com/Konstantinospil/FitVibe/actions/runs/52328258659) (pull request #809 at `d22f8cbd`, all jobs green), with the tests named above. The limit also applies at registration since 28 December 2026 (ADR-079); `tests/backend/integration/email-first-registration.integration.test.ts` checks that.

## Related Artifacts

- **Story**: [US-1.1](../d.User_stories/US-1.1-profile-editing.md)
- **Epic**: [E1](../b.Epics/E1-profile-and-settings.md)
- **Requirement**: [FR-009](../a.Requirements/FR-009-profile-and-settings.md)
- **PRD Reference**: PRD §Profile & Settings
- **TDD Reference**: TDD §Profile & Settings

---

**Last Updated**: 2026-12-28
