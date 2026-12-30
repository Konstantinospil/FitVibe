# US-4.11-AC02: No overlaps

---

**AC ID**: US-4.11-AC02  
**Story ID**: [US-4.11](../d.User_stories/US-4.11-plan-and-find-training-in-the-calendar.md)  
**Status**: Approved  
**Priority**: Medium  
**Test Method**: Integration + component  
**Created**: 2026-12-30  
**Updated**: 2026-12-30

---

## Criterion

Creating a session on a time that is taken is refused like moving one (`422 E.SESSION.SCHEDULE_CONFLICT`), with a message that names the other session. Back-to-back sessions are allowed, and canceled ones take no time.

## Test Method

Integration + component.

## Evidence Required

Named when the tests are written.

## Related Artifacts

- **Story**: [US-4.11](../d.User_stories/US-4.11-plan-and-find-training-in-the-calendar.md)
- **Epic**: [E4](../b.Epics/E4-planner-completion.md)
- **Requirement**: [FR-004](../a.Requirements/FR-004-planner.md)
- **ADR**: [ADR-084](../../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-084-library-nods-calendar-and-live-workout.md)

---

**Last Updated**: 2026-12-30
