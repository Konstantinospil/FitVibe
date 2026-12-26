# US-3.1-AC03: Feed Sorting

---

**AC ID**: US-3.1-AC03  
**Story ID**: [US-3.1](../d.User_stories/US-3.1-public-feed.md)  
**Status**: Verified  
**Priority**: Medium  
**Test Method**: Integration  
**Created**: 2025-01-21  
**Updated**: 2026-12-26

---

## Criterion

Feed supports sorting by date (default), popularity (nods) and relevance through `?sort=date|popularity|relevance`. Relevance orders search results (`?q=`) by where the text matches: the title first, then an exercise, then the athlete's name. Within each, a whole match comes before one at the start, and that before one elsewhere. Equal matches, and a request without a search text, are sorted by date (ADR-070).

**SMART Criteria Checklist**:

- **Specific**: Clear sorting options and parameter format
- **Measurable**: Results sorted correctly by each option
- **Achievable**: Standard sorting pattern
- **Relevant**: Improves feed usability
- **Time-bound**: N/A

## Test Method

Integration tests check the order for each sort against a real database. Home has no search field, so there is no browser test.

## Evidence Required

- `tests/backend/integration/community-criteria.integration.test.ts`

## Verification

Verified on 2026-12-26 against [CI run 52013575847](https://github.com/Konstantinospil/FitVibe/actions/runs/52013575847) (pull request #803 at `068e75f`, all jobs green).

- `tests/backend/integration/community-criteria.integration.test.ts`: the order for relevance, date and popularity, also across pages

## Related Artifacts

- **Story**: [US-3.1](../d.User_stories/US-3.1-public-feed.md)
- **Epic**: [E3](../b.Epics/E3-sharing-and-community.md)
- **Requirement**: [FR-011](../a.Requirements/FR-011-sharing-and-community.md)
- **PRD Reference**: PRD §Sharing & Community
- **TDD Reference**: TDD §Sharing & Community

---

**Last Updated**: 2026-12-26
