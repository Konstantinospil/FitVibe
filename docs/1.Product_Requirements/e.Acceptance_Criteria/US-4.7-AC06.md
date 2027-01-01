# US-4.7-AC06: Workouts a program can use

---

**AC ID**: US-4.7-AC06  
**Story ID**: [US-4.7](../d.User_stories/US-4.7-training-programs.md)  
**Status**: Approved  
**Priority**: Medium  
**Test Method**: Unit + integration  
**Created**: 2027-01-01  
**Updated**: 2027-01-01

---

## Criterion

A program can use every workout its owner can see: their own, other athletes' public ones and global ones. A private workout of somebody else, or one by a blocked athlete, is refused (`422`). Somebody else's or a global workout is copied into the program with its plan and its creator's name, without notes or results. Later changes to the original don't change the program, and the original's owner can still change or remove it. The copy isn't in the Library and is deleted when no program uses it.

## Test Method

Unit + integration.

## Evidence Required

- `tests/backend/integration/programs.integration.test.ts`
- `tests/backend/modules/programs/programs.service.test.ts`

## Related Artifacts

- **Story**: [US-4.7](../d.User_stories/US-4.7-training-programs.md)
- **Epic**: [E4](../b.Epics/E4-planner-completion.md)
- **Requirement**: [FR-004](../a.Requirements/FR-004-planner.md)
- **ADR**: [ADR-086](../../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-086-global-workouts-and-calories.md)

---

**Last Updated**: 2027-01-01
