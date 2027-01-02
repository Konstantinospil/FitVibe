# US-3.12: One Nod That Also Bookmarks

---

**Story ID**: US-3.12  
**Epic ID**: [E3](../b.Epics/E3-sharing-and-community.md)  
**Title**: One Nod That Also Bookmarks  
**Status**: Open  
**Story Points**: 5  
**Priority**: Medium  
**Created**: 2026-12-30  
**Updated**: 2026-12-30

---

## User Story

**As an** athlete  
**I want** to acknowledge and bookmark with one tap  
**So that** I find again what I liked

## Description

A nod is an acknowledgement and a bookmark in one. It replaces the separate bookmark in the feed and works on exercises, workouts and programs in the Library. Decision: [ADR-084](../../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-084-library-nods-calendar-and-live-workout.md). Screens and rules: [Library](../../7.Features/library.md).

## Related Acceptance Criteria

- [US-3.12-AC01](../e.Acceptance_Criteria/US-3.12-AC01.md): One action
- [US-3.12-AC02](../e.Acceptance_Criteria/US-3.12-AC02.md): Lasting access
- [US-3.12-AC03](../e.Acceptance_Criteria/US-3.12-AC03.md): Nods in the feed and the Library
- [US-3.12-AC04](../e.Acceptance_Criteria/US-3.12-AC04.md): What counts

## Dependencies

### Story Dependencies

- [US-3.3: Nods & Bookmarks](../d.User_stories/US-3.3-likes-bookmarks.md): nods and bookmarks as built

## Technical Notes

- `session_bookmarks` is removed; ADR-010's bookmark grant belongs to the nod
- US-3.3-AC03 and US-3.3-AC04 become Superseded with this story

## Definition of Done

- [ ] All acceptance criteria met
- [ ] Code implemented and reviewed
- [ ] Tests written and passing (≥80% coverage)
- [ ] Documentation updated
- [ ] Evidence collected for all ACs

---

**Last Updated**: 2026-12-30
