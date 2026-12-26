# US-3.8-AC01: Social Unit Test Coverage

---

**AC ID**: US-3.8-AC01  
**Story ID**: [US-3.8](../d.User_stories/US-3.8-social-testing.md)  
**Status**: Verified  
**Priority**: Medium  
**Test Method**: Unit  
**Created**: 2025-01-21  
**Updated**: 2026-12-26

---

## Criterion

Unit tests cover like, bookmark, comment, follow, and clone operations with ≥90% code coverage.

**SMART Criteria Checklist**:

- **Specific**: Clear test scope (like, bookmark, comment, follow, clone) and coverage target
- **Measurable**: ≥90% code coverage verified
- **Achievable**: Standard unit testing approach
- **Relevant**: Ensures code quality and correctness
- **Time-bound**: N/A

## Test Method

Unit tests with coverage reporting.

## Evidence Required

- Test coverage reports

## Verification

Verified on 2026-12-26 against [CI run 52013575847](https://github.com/Konstantinospil/FitVibe/actions/runs/52013575847) (pull request #803 at `068e75f`, all jobs green).

- `tests/backend/modules/feed/`: these unit tests, with `sessions.service.test.ts`, cover 95.8 % of the lines of the feed interaction, social, session, publication and discovery services and the clone service. Measured locally on 26 December 2026; the tests passed in CI

## Related Artifacts

- **Story**: [US-3.8](../d.User_stories/US-3.8-social-testing.md)
- **Epic**: [E3](../b.Epics/E3-sharing-and-community.md)
- **Requirement**: [FR-011](../a.Requirements/FR-011-sharing-and-community.md)
- **PRD Reference**: PRD §Sharing & Community
- **TDD Reference**: TDD §Sharing & Community

---

**Last Updated**: 2026-12-26
