# US-3.3: Nods & Bookmarks

---

**Story ID**: US-3.3  
**Epic ID**: [E3](../b.Epics/E3-sharing-and-community.md)  
**Title**: Nods & Bookmarks  
**Status**: Done  
**Story Points**: 5  
**Priority**: Medium  
**Created**: 2025-01-21  
**Updated**: 2026-12-30

> **Rewritten 2026-12-03 ([ADR-053](../../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-053-nods-reward-performances.md)):** likes became nods. A nod rewards one athlete's shared performance and is credited to the athlete who did it; the monthly Billboard on Home shows the top performances and the athlete of the month. Status corrected from Done to Progressing: the criteria are not yet verified with evidence. The file name keeps `likes` so existing links stay valid.

---

> **To change (2026-12-30):** [ADR-084](../../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-084-library-nods-calendar-and-live-workout.md) merges nod and bookmark. This story describes the app until [US-3.12](./US-3.12-one-nod-that-also-bookmarks.md) is built; then US-3.3-AC03 and US-3.3-AC04 become Superseded.

## User Story

**As an** athlete  
**I want** to give a nod to other athletes' shared performances, bookmark them, and see the month's most-nodded performances  
**So that** I can appreciate how others trained, save workouts for later, and find the community's standout efforts

## Description

Athletes can give a nod to another athlete's shared, completed session and take it back, and bookmark or unbookmark shared sessions. A nod belongs to that performance: two athletes doing the same workout are nodded separately. Nobody can nod their own performance. Nod counts show on feed cards and in the workout dialog. The monthly Billboard on Home ranks public performances by nods given this calendar month and names the athlete of the month. All actions are idempotent.

## Related Acceptance Criteria

- [US-3.3-AC01](../e.Acceptance_Criteria/US-3.3-AC01.md): Nod and take back a nod
- [US-3.3-AC02](../e.Acceptance_Criteria/US-3.3-AC02.md): Nod counts
- [US-3.3-AC03](../e.Acceptance_Criteria/US-3.3-AC03.md): Bookmark functionality
- [US-3.3-AC04](../e.Acceptance_Criteria/US-3.3-AC04.md): Bookmark collection view
- [US-3.3-AC05](../e.Acceptance_Criteria/US-3.3-AC05.md): Monthly Billboard

## Dependencies

### Story Dependencies

- [US-3.1: Public Feed](../d.User_stories/US-3.1-public-feed.md): Public sessions must exist

## Technical Notes

- Nod count updates at once; the feed and Billboard reload straight after the server's answer
- All actions are idempotent
- Nods are stored in `feed_nods`, one row per athlete per shared performance (ADR-053)
- Bookmarks paginated

## Test Strategy

- Integration tests for nod, bookmark and Billboard operations
- E2E tests for complete workflow

## Definition of Done

- [x] All acceptance criteria met
- [x] Code implemented and reviewed
- [x] Tests written and passing (≥80% coverage)
- [x] Documentation updated
- [x] Evidence collected for all ACs

---

**Last Updated**: 2026-12-30
**Next Review**: when the nods and Billboard evidence has passed in CI on `feature`
