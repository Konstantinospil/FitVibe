# ADR-049: Daily tracking stays outside the MVP

**Date:** 2026-12-03
**Status:** Partly superseded by ADR-063 (2026-12-22): #291, #292 and #293 are back in scope, requirement first
**Author:** FitVibe team (drafted with Claude)
**Cross-References:** Issues #291, #292, #293, #460, #261, PRD §Vibes (Regeneration), MVP plan decision D2

---

## Context

Four issues were labelled `scope:mvp` in the 26 November triage but describe work no requirement covers:

| Issue | Feature                               |
| ----- | ------------------------------------- |
| #291  | Fasting timer                         |
| #292  | Journal                               |
| #293  | Journal records shown in the calendar |
| #460  | Habit quick-log                       |

There is no FR, epic, story or acceptance criterion for any of them. The PRD only lists fasting as a Regeneration activity (`1.Product_Requirements_Document.md`, Vibes table), which a logged workout already covers. None of the four is in the code. #261 (the Phase 24 tracker) stays open partly because of #293.

The MVP's definition of done is gate-based: GOLD criteria verified, SILVER items Done or explicitly deferred. Work without a requirement has no gate, and these features are not part of the core loop (plan, log, see progress, Vibe balance, share and clone).

## Decision

Daily tracking is not part of the MVP.

- #291, #292, #293 and #460 move from `scope:mvp` to `scope:parking-lot`, each with a comment pointing to this ADR.
- Because no requirement governs them, no SILVER deferral needs recording; the parking-lot label and this ADR are the record.
- #261 no longer waits on #293; it stays open only for #289 (logging) until that closes.
- If daily tracking comes back, it starts with a requirement (FR, epic, stories and criteria) and a gate, before any build.

## Consequences

- The MVP issue count drops by four.
- The calendar, Home and Log keep their current scope; no Journal or fasting entry points are added.
- Fasting can still be logged as a Regeneration workout, as today.

## Alternatives Considered

| Option                                     | Description              | Reason Rejected                                                                         |
| ------------------------------------------ | ------------------------ | --------------------------------------------------------------------------------------- |
| Write a requirement and keep it in the MVP | New FR, epic and stories | Adds a feature outside the core loop to an MVP that is already mostly the vNext roadmap |
| Keep some of the four                      | Split the set            | No requirement backs any of them; the owner chose the parking lot for all               |

## References

- MVP plan, section 6 (D2) and section 8 (issue triage)
- `docs/1.Product_Requirements/1.Product_Requirements_Document.md`

## Status Log

| Version | Date       | Change        | Author                     |
| ------- | ---------- | ------------- | -------------------------- |
| v1.0    | 2026-12-03 | Accepted (D2) | FitVibe team (with Claude) |
