# US-3.7-AC01: Content Reporting

---

**AC ID**: US-3.7-AC01  
**Story ID**: [US-3.7](../d.User_stories/US-3.7-content-reporting.md)  
**Status**: Verified  
**Priority**: Medium  
**Test Method**: Integration + E2E  
**Created**: 2025-01-21  
**Updated**: 2026-12-28

---

## Criterion

Users report sessions through `POST /api/v1/feed/item/:feedItemId/report` and comments through `POST /api/v1/feed/comments/:commentId/report`, with a reason and optional details. A repeated request with the same `Idempotency-Key` creates one report. In the app, a shared workout and each comment of someone else offer "Report".

> The route differs from the first version of this criterion. ADR-079 records the decision.

**SMART Criteria Checklist**:

- **Specific**: Clear API endpoint and report content types
- **Measurable**: Reports created, idempotent behavior verified
- **Achievable**: Standard reporting pattern
- **Relevant**: Content moderation capability
- **Time-bound**: N/A

## Test Method

Integration tests verify API functionality and E2E tests verify complete workflow.

## Evidence Required

- `tests/backend/integration/community-criteria.integration.test.ts`
- `tests/frontend/e2e/social.spec.cjs`: an athlete reports a comment

## Verification

Verified on 2026-12-28 against [CI run 52193602314](https://github.com/Konstantinospil/FitVibe/actions/runs/52193602314) (pull request #809 at `d6936785`, all jobs green), with the tests named above.

Earlier: verified on 2026-12-26 against [CI run 52020801127](https://github.com/Konstantinospil/FitVibe/actions/runs/52020801127) (pull request #803 at `75aa1e8`, all jobs green).

- `tests/backend/integration/community-criteria.integration.test.ts`: a repeated report of a workout or a comment is stored once

## Related Artifacts

- **Story**: [US-3.7](../d.User_stories/US-3.7-content-reporting.md)
- **Epic**: [E3](../b.Epics/E3-sharing-and-community.md)
- **Requirement**: [FR-011](../a.Requirements/FR-011-sharing-and-community.md)
- **PRD Reference**: PRD §Sharing & Community
- **TDD Reference**: TDD §Sharing & Community

---

**Last Updated**: 2026-12-28
