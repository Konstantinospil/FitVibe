# US-9.1-AC01: Structured JSON Logs

---

**AC ID**: US-9.1-AC01
**Story ID**: [US-9.1](../d.User_stories/US-9.1-structured-logging.md)
**Status**: Verified
**Priority**: Medium
**Test Method**: Integration
**Created**: 2025-01-21
**Updated**: 2026-12-28

---

## Criterion

Every log line of the backend, the page server and the web servers is one JSON object with time and level. The line for a request also has the request ID, route pattern, status and duration. Raw user IDs and other personal data are excluded: a signed-in user appears only as a one-way keyed hash, and IP addresses are shortened (ADR-077).

**SMART Criteria Checklist**:

- **Specific**: Clear log format and field requirements
- **Measurable**: Logs are JSON, required fields present, no PII
- **Achievable**: Standard structured logging approach
- **Relevant**: Observability and debugging
- **Time-bound**: N/A

## Test Method

Integration tests verify log format and PII scanning.

## Evidence Required

- `tests/backend/integration/log-privacy.integration.test.ts`: the real server's log while athletes use it
- `tests/backend/config/log-privacy.test.ts` and `logger.test.ts`: what is hashed, withheld and shortened
- `tests/backend/middlewares/request-logger.test.ts`: the fields of a request
- `tests/frontend/ssr/serverLog.test.ts`: the page server
- `tests/qa/ci-cd-contract.test.cjs`: the web servers

## Verification

Verified on 2026-12-28 against [CI run 52328258659](https://github.com/Konstantinospil/FitVibe/actions/runs/52328258659) (branch of pull request #809 at `d22f8cbd`, all jobs green), with the tests named above.

## Related Artifacts

- **Story**: [US-9.1](../d.User_stories/US-9.1-structured-logging.md)
- **Epic**: [E9](../b.Epics/E9-observability.md)
- **Requirement**: [NFR-007](../a.Requirements/NFR-007-observability.md)
- **PRD Reference**: PRD §Observability
- **TDD Reference**: TDD §Observability

---

**Last Updated**: 2026-12-28
**Verified By**: {Name/Team}
**Verified Date**: {YYYY-MM-DD}
