# US-3.1-AC04: Feed Performance

---

**AC ID**: US-3.1-AC04  
**Story ID**: [US-3.1](../d.User_stories/US-3.1-public-feed.md)  
**Status**: Approved  
**Priority**: Medium  
**Test Method**: Performance  
**Created**: 2025-01-21  
**Updated**: 2026-12-26

---

## Criterion

Feed response time p95 ≤400ms per PRD performance targets. The feed is not kept in a shared cache, because each answer depends on the signed-in athlete (ADR-070).

**SMART Criteria Checklist**:

- **Specific**: Clear performance target, and no shared cache
- **Measurable**: Response time p95 ≤400ms
- **Achievable**: Realistic performance target without a cache
- **Relevant**: Ensures good user experience
- **Time-bound**: Response time ≤400ms

## Test Method

`tests/backend/performance/feed-performance.test.ts` measures 100 requests per case over HTTP, with 1,000 shared workouts in a real database.

## Evidence Required

- Performance metrics showing p95 ≤400ms

## Verification

- [ ] Criterion is specific and measurable
- [ ] Test method is appropriate
- [ ] Evidence requirements are clear

## Related Artifacts

- **Story**: [US-3.1](../d.User_stories/US-3.1-public-feed.md)
- **Epic**: [E3](../b.Epics/E3-sharing-and-community.md)
- **Requirement**: [FR-011](../a.Requirements/FR-011-sharing-and-community.md)
- **PRD Reference**: PRD §Sharing & Community
- **TDD Reference**: TDD §Sharing & Community

---

**Last Updated**: 2026-12-26  
**Verified By**: {Name/Team}  
**Verified Date**: {YYYY-MM-DD}
