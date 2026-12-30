# Epic 5: Logging & Import

---

**Epic ID**: E5  
**Requirement ID**: [FR-005](../a.Requirements/FR-005-logging-and-import.md)  
**Title**: Logging & Import  
**Status**: Progressing  
**Priority**: Medium  
**Gate**: SILVER  
**Estimated Total Effort**: 10-15 story points  
**Created**: 2025-01-20  
**Updated**: 2026-12-30

---

## Description

Enable users to log workouts manually or import from external sources (GPX/FIT files) with accurate metric calculations, offline support, and robust file parsing.

## Business Value

Allows users to capture their training data efficiently, either through manual entry or by importing from fitness devices. This reduces friction and increases data accuracy.

## Related Activities

- [E5-A1: Manual Session Logging](../c.Activities/E5-A1-manual-session-logging.md)
- [E5-A2: GPX File Import](../c.Activities/E5-A2-gpx-file-import.md)
- [E5-A3: FIT File Import](../c.Activities/E5-A3-fit-file-import.md)
- [E5-A4: Metric Calculation Engine](../c.Activities/E5-A4-metric-calculation-engine.md)
- [E5-A5: Offline Support & Sync](../c.Activities/E5-A5-offline-support-and-sync.md)
- [E5-A6: Import Testing Suite](../c.Activities/E5-A6-import-testing-suite.md)

## Related User Stories

- [US-5.1: Manual Logging](../d.User_stories/US-5.1-manual-logging.md)
- [US-5.2: GPX Import](../d.User_stories/US-5.2-gpx-import.md)
- [US-5.3: FIT Import](../d.User_stories/US-5.3-fit-import.md)
- [US-5.4: Metric Calculation](../d.User_stories/US-5.4-metric-calculation.md)
- [US-5.5: Offline Support](../d.User_stories/US-5.5-offline-support.md)
- [US-5.6: Import Testing](../d.User_stories/US-5.6-import-testing.md)
- [US-5.7: Correct a Finished Workout](../d.User_stories/US-5.7-correct-a-finished-workout.md)
- [US-5.8: One Session at a Time](../d.User_stories/US-5.8-one-session-at-a-time.md)
- [US-5.9: Exercise Timer with Sound](../d.User_stories/US-5.9-exercise-timer-with-sound.md)

## Dependencies

### Epic Dependencies

- [FR-005: Logging & Import](../a.Requirements/FR-005-logging-and-import.md): Parent requirement
- [FR-001: User Registration](../a.Requirements/FR-001-user-registration.md): User accounts
- [FR-002: Login & Session](../a.Requirements/FR-002-login-and-session.md): Authentication
- [FR-004: Planner](../a.Requirements/FR-004-planner.md): Session planning

### Blocking Dependencies

{Note: Blocking dependencies will be identified as activities are defined}

## Success Criteria

- Users can log session metrics manually
- GPX and FIT file import works correctly (≥99% valid samples)
- Metric calculations are accurate and idempotent
- Offline logging and sync works reliably
- File parsing handles edge cases gracefully

## Risks & Mitigation

- **Risk**: Malformed files may cause parser errors
  - **Mitigation**: Robust error handling and validation
- **Risk**: Large file imports may impact performance
  - **Mitigation**: Streaming parsing and progress indicators
- **Risk**: Offline sync conflicts may cause data loss
  - **Mitigation**: Conflict resolution and retry logic

---

**Last Updated**: 2026-12-30  
**Next Review**: 2025-02-21
