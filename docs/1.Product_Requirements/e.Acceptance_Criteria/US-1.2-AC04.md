# US-1.2-AC04: Default Avatar Placeholder

---

**AC ID**: US-1.2-AC04  
**Story ID**: [US-1.2](../d.User_stories/US-1.2-avatar-upload.md)  
**Status**: Verified  
**Priority**: Medium  
**Test Method**: E2E  
**Created**: 2025-01-21  
**Updated**: 2025-12-14  
**Completed**: 2025-12-14

---

## Criterion

Users without avatars see a default placeholder image; placeholder is accessible and properly sized.

**SMART Criteria Checklist**:

- **Specific**: Clear placeholder requirement and accessibility
- **Measurable**: Placeholder displayed and accessible
- **Achievable**: Standard placeholder pattern
- **Relevant**: User experience and accessibility
- **Time-bound**: N/A

## Test Method

E2E tests verify placeholder display and accessibility.

## Evidence Required

- `tests/frontend/pages/Settings.test.tsx`: "shows the user's initials when no avatar exists"
- `tests/frontend/ui/Avatar.test.tsx`: "renders initials format as a labelled accessible image placeholder"

## Verification

Verified on 2026-12-28 against [CI run 52328258659](https://github.com/Konstantinospil/FitVibe/actions/runs/52328258659) (pull request #809 at `d22f8cbd`, all jobs green), with the tests named above. The placeholder is an image element with the athlete's initials.

## Related Artifacts

- **Story**: [US-1.2](../d.User_stories/US-1.2-avatar-upload.md)
- **Epic**: [E1](../b.Epics/E1-profile-and-settings.md)
- **Requirement**: [FR-009](../a.Requirements/FR-009-profile-and-settings.md)
- **PRD Reference**: PRD §Profile & Settings
- **TDD Reference**: TDD §Profile & Settings

---

**Last Updated**: 2026-12-28
