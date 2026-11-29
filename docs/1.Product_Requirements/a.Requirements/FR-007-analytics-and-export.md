# FR-007 — Analytics & Export

---

**Requirement ID**: FR-007  
**Type**: Functional Requirement  
**Title**: Analytics & Export  
**Status**: Done  
**Priority**: High  
**Gate**: GOLD  
**Owner**: ENG/QA  
**Created**: 2025-11-21  
**Updated**: 2026-11-29

---

## Executive Summary

This functional requirement specifies analytics & export capabilities that the system must provide.

Provide users with insights into their training progress and ability to export data.

## Business Context

- **Business Objective**: Provide users with insights into their training progress and ability to export data.
- **Success Criteria**: Users can view accurate analytics and export their data in CSV/JSON format within 24h.
- **Target Users**: Authenticated users viewing progress

## Traceability

- **PRD Reference**: PRD §Analytics
- **TDD Reference**: TDD §Analytics

## Functional Requirements

### Analytics

The system shall provide analytics with the following capabilities:

- **Aggregations**: Weekly, monthly, and custom range aggregations
- **Accuracy**: Aggregations match DB-level checks within ±0.5%
- **Personal Bests**: Calculate and display personal bests correctly
- **Streaks**: Compute streaks correctly, break on skipped days as specified

### Data Export

- **Export Formats**: Export data in CSV/JSON format
- **Schema Compliance**: Correct schema (UTF-8, CRLF normalized)
- **Performance**: Downloadable under ≤1s for ≤10k rows
- **Privacy Controls**: Exclude private sessions by default, toggle to include with warning

### Dashboard

- **Visualizations**: Display analytics in clear, accessible visualizations
- **Time Ranges**: Support multiple time range selections
- **Real-Time Updates**: Analytics update when new data is available

## Implementation status (2026-11-29)

Every criterion is met as of PR #696 (MVP step 3). Before it, the status said "Done" but no page showed the analytics, and `GET /progress/summary` and the CSV export failed against a real database: they read columns the `session_summary` view doesn't have. All range figures now come from one query over the base tables.

| Criterion                                                 | Evidence                                                                                                                                                                   |
| --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Weekly, monthly and custom range aggregations             | `group_by=day\|week\|month`; `period=7\|30\|90` or `from`/`to` (calendar dates, UTC, both included, at most 366 days) on summary, trends, exercises and export             |
| Accuracy within ±0.5%                                     | Exact against the database: completed sets of completed workouts only (ADR-042); `progress-insights.integration.test.ts` compares the API with logged workouts on Postgres |
| Personal bests                                            | `GET /progress/records`: heaviest set and most repetitions per exercise, dated by the first workout that reached them                                                      |
| Streaks                                                   | `current_streak_days` in the summary: current through today, broken once a whole day passes without a workout                                                              |
| Export CSV/JSON                                           | `GET /progress/export?format=csv\|json`; Insights downloads the CSV                                                                                                        |
| UTF-8, CRLF                                               | `Content-Type: text/csv; charset=utf-8`; every line ends in CRLF; quotes, commas and line breaks escaped; cells that start like a formula are kept as text                 |
| ≤1 s for ≤10k rows                                        | Measured on PostgreSQL 16 with 10,000 sets in 200 workouts: building and rendering the 90-day report took 150–220 ms (5 runs)                                              |
| Private sessions excluded by default, toggle with warning | `include_private` defaults to false; Insights has an "Include private workouts" box that shows a warning when ticked                                                       |
| Accessible visualisations                                 | Bar chart with hover values and a table of the same numbers (shown on request, always read by screen readers)                                                              |
| Multiple time ranges                                      | 7, 30 and 90 days, or custom dates; by day, week or month                                                                                                                  |
| Updates when new data arrives                             | No server cache; Insights refetches on open; `insights.spec.cjs` checks a new record appears straight away                                                                 |

**Note on privacy:** workouts are private unless shared, and the editor saves them as private. So a default export holds only shared workouts, often none, until the athlete ticks "Include private workouts". This follows the requirement as written; revisit it if exports should default to the athlete's own full data.

## Related Epics

- [E15: Analytics & Export](../b.Epics/E15-analytics-and-export.md)

## Dependencies

### Technical Dependencies

- Analytics calculation engine
- Export generation system
- Visualization library

### Feature Dependencies

- [FR-004: Planner](./FR-004-planner.md) - Session planning data
- [FR-005: Logging & Import](./FR-005-logging-and-import.md) - Session data
- [NFR-002: Privacy](./NFR-002-privacy.md) - Privacy controls

## Constraints

### Technical Constraints

- Export generation ≤1s for ≤10k rows
- Aggregation accuracy ±0.5%
- UTF-8 encoding required

### Business Constraints

- Private sessions excluded by default
- Export must be GDPR compliant

## Assumptions

- Users want to track their progress
- Export functionality is important for data portability
- Analytics accuracy is critical

## Risks & Issues

- **Risk**: Large exports may impact performance
- **Risk**: Analytics calculations may be inaccurate
- **Risk**: Export may expose sensitive data

## Open Questions

- Should there be export size limits?
- What analytics are most valuable to users?

## Related Requirements

- [FR-004: Planner](./FR-004-planner.md) - Session data
- [FR-005: Logging & Import](./FR-005-logging-and-import.md) - Session data
- [NFR-002: Privacy](./NFR-002-privacy.md) - Privacy and GDPR

---

**Last Updated**: 2025-01-21  
**Next Review**: 2025-02-21
