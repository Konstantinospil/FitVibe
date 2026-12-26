# ADR-063: Milestone 2 includes the parked athlete features

**Date:** 2026-12-22
**Status:** Accepted
**Author:** FitVibe team (drafted with Claude)
**Cross-References:** ADR-049 (daily tracking outside the MVP), ADR-048, MVP plan sections 1 and 8, Milestone 2

---

## Context

Milestone 2 has 30 open issues. The MVP plan put 10 of them in the MVP, parked 15 and deferred 5. The product owner wants to finish the milestone on one branch and to put function before infrastructure and testing work.

## Decision

1. **In scope, on `fix/milestone-2`:** the 10 MVP issues (#259, #260, #261, #271, #274, #287, #288, #348, #366, #368), #702, and the parked athlete features #291, #292, #293, #349, #364, #365 and #367.
2. **This reverses ADR-049 for #291, #292 and #293.** ADR-049's condition still holds: daily tracking gets a requirement, stories and criteria before any code. #460 stays parked.
3. **Not in scope:** the infrastructure, security, documentation, test and research issues #353, #369, #370, #371, #372, #380, #381 and #382, and the coach workflows #247, #248, #249, #250 and #263.
4. **`/dashboard` stays its own page** (MVP plan D6). #288's redirect to Home is dropped.
5. **The definition of done keeps its GOLD evidence rule.** Only infrastructure work moves back.

## Consequences

- **Amended 2026-12-23:** #364 (Raw vs Adjusted) left Milestone 2 and moved to M6 as well. It is the largest single item and nothing else in the milestone depends on it.
- The 13 issues in point 3 moved to the milestone "M6 — Post-MVP: Hardening, Research & Coach Workflows" on 2026-12-23.
