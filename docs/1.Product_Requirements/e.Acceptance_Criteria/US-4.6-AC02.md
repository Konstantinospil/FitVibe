# US-4.6-AC02: Mine and Public Lists, and Their Privacy Rules

---

**AC ID**: US-4.6-AC02  
**Story ID**: [US-4.6](../d.User_stories/US-4.6-reusable-workouts.md)  
**Status**: Approved  
**Priority**: Medium  
**Test Method**: Integration + component  
**Created**: 2026-12-04  
**Updated**: 2026-12-04

---

## Criterion

The Library has an **Exercises** and a **Workouts** tab. Workouts shows **Mine** (the athlete's own workouts) or **Public** (every public workout), newest first and paged (`GET /api/v1/workouts?scope=mine|public`). Each card shows the name, the owner on Public, the planned length, the number of exercises and the Vibes the workout trains; **Details** lists its exercises with their planned sets (`GET /api/v1/workouts/:id`). A private workout is visible only to its owner (`404` for anyone else). Public lists and details leave out archived workouts, workouts whose source session is deleted, workouts whose owner is not active, and workouts across a block between viewer and owner. A public workout never exposes what its owner actually did, nor their notes, photo or results. Empty, loading and error states explain themselves, in all five languages.

**SMART Criteria Checklist**:

- **Specific**: Both lists, the card contents and every exclusion are named
- **Measurable**: Each rule has a test against real Postgres
- **Achievable**: Indexed queries on the new table
- **Relevant**: Lets athletes find and share reusable training
- **Time-bound**: N/A

## Test Method

Integration + component.

## Evidence Required

- `tests/backend/integration/workouts.integration.test.ts` (scopes, order, paging, every exclusion, no performed values in details)
- `tests/frontend/components/LibraryWorkouts.test.tsx`
- `node tests/qa/check-i18n.cjs`

## Related Artifacts

- **Story**: [US-4.6](../d.User_stories/US-4.6-reusable-workouts.md)
- **Epic**: [E4](../b.Epics/E4-planner-completion.md)
- **Requirement**: [FR-004](../a.Requirements/FR-004-planner.md)
- **ADR**: [ADR-052](../../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-052-reusable-workouts.md)

---

**Last Updated**: 2026-12-04  
**Verified By**: {Name/Team}  
**Verified Date**: {YYYY-MM-DD}
