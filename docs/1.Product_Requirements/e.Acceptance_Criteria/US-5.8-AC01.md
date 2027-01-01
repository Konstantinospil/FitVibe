# US-5.8-AC01: Second start refused

---

**AC ID**: US-5.8-AC01  
**Story ID**: [US-5.8](../d.User_stories/US-5.8-one-session-at-a-time.md)  
**Status**: Approved  
**Priority**: Medium  
**Test Method**: Integration  
**Created**: 2026-12-30  
**Updated**: 2026-12-30

---

## Criterion

While a session of the athlete is in progress, starting another one is refused by the server (`409 E.SESSION.ALREADY_ACTIVE`) with the id and name of the running one, also for simultaneous requests and from another device.

## Test Method

Integration.

## Evidence Required

Named when the tests are written.

## Related Artifacts

- **Story**: [US-5.8](../d.User_stories/US-5.8-one-session-at-a-time.md)
- **Epic**: [E5](../b.Epics/E5-logging-and-import.md)
- **Requirement**: [FR-005](../a.Requirements/FR-005-logging-and-import.md)
- **ADR**: [ADR-084](../../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-084-library-nods-calendar-and-live-workout.md)

---

**Last Updated**: 2026-12-30
