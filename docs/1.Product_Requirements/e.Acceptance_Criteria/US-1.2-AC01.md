# US-1.2-AC01: Avatar Upload API

---

**AC ID**: US-1.2-AC01  
**Story ID**: [US-1.2](../d.User_stories/US-1.2-avatar-upload.md)  
**Status**: Verified  
**Priority**: Medium  
**Test Method**: Integration  
**Created**: 2025-01-21  
**Updated**: 2025-12-14  
**Completed**: 2025-12-14

---

## Criterion

Users can upload avatar images via POST /api/v1/users/me/avatar; accepted formats: JPEG, PNG, WebP; max size 5MB; rejected with 422 if invalid.

**SMART Criteria Checklist**:

- **Specific**: Clear API endpoint, formats, and size limit
- **Measurable**: 422 status code for invalid files
- **Achievable**: Standard file upload pattern
- **Relevant**: Core functionality for avatar management
- **Time-bound**: N/A

## Test Method

Integration tests verify upload functionality and validation.

## Evidence Required

- `tests/backend/integration/avatar-upload.integration.test.ts`: "should accept JPEG image"; "should accept WebP image"; "should reject unsupported file type"; "should reject file that is too large"

## Verification

Verified on 2026-12-28 against [CI run 52328258659](https://github.com/Konstantinospil/FitVibe/actions/runs/52328258659) (pull request #809 at `d22f8cbd`, all jobs green), with the tests named above.

## Related Artifacts

- **Story**: [US-1.2](../d.User_stories/US-1.2-avatar-upload.md)
- **Epic**: [E1](../b.Epics/E1-profile-and-settings.md)
- **Requirement**: [FR-009](../a.Requirements/FR-009-profile-and-settings.md)
- **PRD Reference**: PRD §Profile & Settings
- **TDD Reference**: TDD §Profile & Settings

---

**Last Updated**: 2026-12-28
