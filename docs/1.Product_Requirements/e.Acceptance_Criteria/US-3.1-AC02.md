# US-3.1-AC02: Feed Search

---

**AC ID**: US-3.1-AC02  
**Story ID**: [US-3.1](../d.User_stories/US-3.1-public-feed.md)  
**Status**: Verified  
**Priority**: Medium  
**Test Method**: E2E  
**Created**: 2025-01-21  
**Updated**: 2026-12-26

---

## Criterion

Feed supports search via ?q=keyword parameter; search matches session titles, exercise names, and user aliases.

**SMART Criteria Checklist**:

- **Specific**: Clear search parameter and matching fields
- **Measurable**: Search matches titles, exercise names, aliases
- **Achievable**: Standard search pattern
- **Relevant**: Enhances feed usability
- **Time-bound**: N/A

## Test Method

E2E tests verify search functionality.

## Evidence Required

- Search functionality tests
- Search result screenshots

## Verification

Verified on 2026-12-26 against [CI run 52013575847](https://github.com/Konstantinospil/FitVibe/actions/runs/52013575847) (pull request #803 at `068e75f`, all jobs green).

- `tests/backend/integration/community-criteria.integration.test.ts`: title, exercise and athlete, each workout once

## Related Artifacts

- **Story**: [US-3.1](../d.User_stories/US-3.1-public-feed.md)
- **Epic**: [E3](../b.Epics/E3-sharing-and-community.md)
- **Requirement**: [FR-011](../a.Requirements/FR-011-sharing-and-community.md)
- **PRD Reference**: PRD §Sharing & Community
- **TDD Reference**: TDD §Sharing & Community

---

**Last Updated**: 2026-12-26
