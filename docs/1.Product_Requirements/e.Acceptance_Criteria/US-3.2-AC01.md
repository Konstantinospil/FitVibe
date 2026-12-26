# US-3.2-AC01: Session Visibility Toggle

---

**AC ID**: US-3.2-AC01  
**Story ID**: [US-3.2](../d.User_stories/US-3.2-session-visibility.md)  
**Status**: Verified  
**Priority**: Medium  
**Test Method**: Integration + E2E  
**Created**: 2025-01-21  
**Updated**: 2026-12-26

---

## Criterion

Users can toggle session visibility (private/public) via PATCH /api/v1/sessions/:id with visibility field; default is private.

**SMART Criteria Checklist**:

- **Specific**: Clear API endpoint and visibility options
- **Measurable**: Visibility toggled successfully, default is private
- **Achievable**: Standard toggle pattern
- **Relevant**: Core privacy functionality
- **Time-bound**: N/A

## Test Method

Integration tests verify API functionality and E2E tests verify complete workflow.

## Evidence Required

- Visibility toggle tests
- API responses

## Verification

Verified on 2026-12-26 against [CI run 52013575847](https://github.com/Konstantinospil/FitVibe/actions/runs/52013575847) (pull request #803 at `068e75f`, all jobs green).

- `tests/backend/integration/community-criteria.integration.test.ts`: private by default, then shared and taken back

## Related Artifacts

- **Story**: [US-3.2](../d.User_stories/US-3.2-session-visibility.md)
- **Epic**: [E3](../b.Epics/E3-sharing-and-community.md)
- **Requirement**: [FR-011](../a.Requirements/FR-011-sharing-and-community.md)
- **PRD Reference**: PRD §Sharing & Community
- **TDD Reference**: TDD §Sharing & Community

---

**Last Updated**: 2026-12-26
