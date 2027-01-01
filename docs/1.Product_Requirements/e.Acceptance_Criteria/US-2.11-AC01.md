# US-2.11-AC01: Four types

---

**AC ID**: US-2.11-AC01  
**Story ID**: [US-2.11](../d.User_stories/US-2.11-what-an-exercise-is.md)  
**Status**: Approved  
**Priority**: Medium  
**Test Method**: Unit + integration  
**Created**: 2026-12-30  
**Updated**: 2026-12-31

---

## Criterion

An exercise has exactly one type: distance/duration, duration, repetition or result. The server accepts only targets and results that fit the type: distance, time or both; time; or repetitions. A result takes no number: each set is completed or not completed. Load is accepted for every type except result. Other values are refused (`422`). The sets of an interval also hold its work time (ADR-046). The type can't be changed once the exercise is in a workout or session.

## Test Method

Unit + integration.

## Evidence Required

- `tests/backend/integration/exercise-definition.integration.test.ts`
- `tests/backend/modules/exercises/exercise.service.test.ts`
- `tests/frontend/lib/setMetrics.test.ts`
- `tests/frontend/lib/liveWorkout.test.ts`

## Related Artifacts

- **Story**: [US-2.11](../d.User_stories/US-2.11-what-an-exercise-is.md)
- **Epic**: [E2](../b.Epics/E2-exercise-library.md)
- **Requirement**: [FR-010](../a.Requirements/FR-010-exercise-library.md)
- **ADR**: [ADR-085](../../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-085-what-an-exercise-is.md)

---

**Last Updated**: 2026-12-31
