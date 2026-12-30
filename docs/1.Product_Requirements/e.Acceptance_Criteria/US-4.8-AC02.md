# US-4.8-AC02: Fit the weeks

---

**AC ID**: US-4.8-AC02  
**Story ID**: [US-4.8](../d.User_stories/US-4.8-start-a-fitted-plan.md)  
**Status**: Approved  
**Priority**: Medium  
**Test Method**: Unit  
**Created**: 2026-12-30  
**Updated**: 2026-12-30

---

## Criterion

Weeks are counted back from the end date. With more time, weeks other than the first and the taper are repeated with the same load, evenly spread. If the program is too long by up to double, weeks are removed, evenly spread. If it needs more than double the time, weeks are cut backwards from the taper, or from the end when there is no taper. The first week, the taper and at least one week of each phase are always kept; if they don't fit, the program can't be started (`422`) and the app offers a shorter variant or a later end date.

## Test Method

Unit.

## Evidence Required

Named when the tests are written.

## Related Artifacts

- **Story**: [US-4.8](../d.User_stories/US-4.8-start-a-fitted-plan.md)
- **Epic**: [E4](../b.Epics/E4-planner-completion.md)
- **Requirement**: [FR-004](../a.Requirements/FR-004-planner.md)
- **ADR**: [ADR-081](../../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-081-training-programs-fitted-to-the-athlete.md)

---

**Last Updated**: 2026-12-30
