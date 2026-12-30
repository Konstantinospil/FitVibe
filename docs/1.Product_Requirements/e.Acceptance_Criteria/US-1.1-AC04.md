# US-1.1-AC04: Weight Unit Conversion

---

**AC ID**: US-1.1-AC04  
**Story ID**: [US-1.1](../d.User_stories/US-1.1-profile-editing.md)  
**Status**: Verified  
**Priority**: Medium  
**Test Method**: Integration  
**Created**: 2025-01-21  
**Updated**: 2025-12-14  
**Completed**: 2025-12-14

---

## Criterion

Weight is stored internally as kg (weight_kg) regardless of user's preferred unit; UI converts for display based on user's weight_unit preference.

**SMART Criteria Checklist**:

- **Specific**: Clear storage format and conversion behavior
- **Measurable**: DB records show kg, UI shows converted value
- **Achievable**: Standard unit conversion pattern
- **Relevant**: Supports user preference while maintaining data consistency
- **Time-bound**: N/A

## Test Method

Integration tests verify storage format and UI conversion.

## Evidence Required

- `tests/backend/integration/profile-editing.integration.test.ts`: "should update weight with unit conversion"
- `tests/frontend/pages/Settings.test.tsx`: "shows the stored weight in pounds and saves kilograms"; "takes stones and pounds in two fields and saves kilograms (ADR-084)"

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
