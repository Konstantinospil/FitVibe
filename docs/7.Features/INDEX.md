# Feature index

One document per feature, as athletes know it. It is the first place to look: it says what the feature does, what was decided and what is built. Reasons are in the ADRs and testable criteria in the user stories; a feature document links to them and doesn't repeat them.

**Order** is the order in which the missing documents are written.

## Training

| Feature                                 | What it's for                                          | Where                          | Requirements                                                                                                                                        | Feature status          | Document        |
| --------------------------------------- | ------------------------------------------------------ | ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- | --------------- |
| [Program planner](./program-planner.md) | Build programs week by week and fit them to an athlete | Calendar and Library (planned) | [FR-004](../1.Product_Requirements/a.Requirements/FR-004-planner.md), [FR-010](../1.Product_Requirements/a.Requirements/FR-010-exercise-library.md) | Accepted, being built   | Written         |
| [Calendar](./calendar.md)               | Plan, move and see sessions by month, week and day     | `/calendar`                    | [FR-004](../1.Product_Requirements/a.Requirements/FR-004-planner.md)                                                                                | Built, changes accepted | Written         |
| [Library](./library.md)                 | Exercises, saved workouts and bookmarks                | `/library`                     | [FR-010](../1.Product_Requirements/a.Requirements/FR-010-exercise-library.md), [FR-004](../1.Product_Requirements/a.Requirements/FR-004-planner.md) | Built, changes accepted | Written         |
| [Exercises](./exercises.md)             | What an exercise is, its types and the global list     | `/library`                     | [FR-010](../1.Product_Requirements/a.Requirements/FR-010-exercise-library.md)                                                                       | Decided, not built      | Written         |
| [Live workout](./live-workout.md)       | Record a workout while training                        | `/start`, `/start/:id`         | [FR-005](../1.Product_Requirements/a.Requirements/FR-005-logging-and-import.md)                                                                     | Built, changes accepted | Written         |
| Log and session details                 | Record a past workout, see a session, correct it       | `/log`, `/sessions/:id`        | [FR-005](../1.Product_Requirements/a.Requirements/FR-005-logging-and-import.md)                                                                     | Built                   | To write, no. 1 |

## Progress and motivation

| Feature                  | What it's for                                                  | Where                              | Requirements                                                                                                                                                   | Feature status | Document        |
| ------------------------ | -------------------------------------------------------------- | ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- | --------------- |
| Insights                 | Totals, trends, personal records and CSV export                | `/insights`                        | [FR-007](../1.Product_Requirements/a.Requirements/FR-007-analytics-and-export.md)                                                                              | Built          | To write, no. 2 |
| Vibes, points and badges | Vibeform, Vibe levels, points and badges                       | `/dashboard`, `/points`, `/badges` | [FR-006](../1.Product_Requirements/a.Requirements/FR-006-gamification.md), [FR-015](../1.Product_Requirements/a.Requirements/FR-015-vibe-balance.md)           | Built          | To write, no. 3 |
| Journal                  | Mood, stress, sleep, measurements, fasting and progress photos | `/journal`                         | [FR-018](../1.Product_Requirements/a.Requirements/FR-018-daily-tracking.md), [FR-014](../1.Product_Requirements/a.Requirements/FR-014-profile-measurements.md) | Built          | To write, no. 4 |
| Challenges               | Compete in challenges                                          | None yet                           | [FR-016](../1.Product_Requirements/a.Requirements/FR-016-challenges.md)                                                                                        | Not built      | When planned    |

## Community

| Feature            | What it's for                                        | Where                | Requirements                                                                                | Feature status | Document        |
| ------------------ | ---------------------------------------------------- | -------------------- | ------------------------------------------------------------------------------------------- | -------------- | --------------- |
| Home and feed      | Athlete hub with recent activity, Billboard and feed | `/`                  | [FR-011](../1.Product_Requirements/a.Requirements/FR-011-sharing-and-community.md)          | Built          | To write, no. 5 |
| Social and sharing | Follow, block, report, and share by link             | `/social`, `/shared` | [FR-011](../1.Product_Requirements/a.Requirements/FR-011-sharing-and-community.md)          | Built          | To write, no. 6 |
| Coaching           | Coaches assign training to athletes                  | None yet             | [FR-012](../1.Product_Requirements/a.Requirements/FR-012-coach-training-unit-assignment.md) | Not built      | When planned    |

## Account and operation

| Feature                        | What it's for                                        | Where                            | Requirements                                                                                                                                                                                                                          | Feature status      | Document         |
| ------------------------------ | ---------------------------------------------------- | -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- | ---------------- |
| Registration and sign-in       | Account, sign-in, second factor and new passwords    | `/register`, `/login`            | [FR-001](../1.Product_Requirements/a.Requirements/FR-001-user-registration.md), [FR-002](../1.Product_Requirements/a.Requirements/FR-002-login-and-session.md), [FR-003](../1.Product_Requirements/a.Requirements/FR-003-authwall.md) | Built               | To write, no. 7  |
| Settings and profile           | Profile, preferences, languages and avatar           | `/settings`                      | [FR-009](../1.Product_Requirements/a.Requirements/FR-009-profile-and-settings.md), [NFR-006](../1.Product_Requirements/a.Requirements/NFR-006-i18n.md)                                                                                | Built               | To write, no. 8  |
| Privacy, age and personal data | Consent, age rules, data export and account deletion | `/settings`, `/privacy`          | [NFR-002](../1.Product_Requirements/a.Requirements/NFR-002-privacy.md), [FR-017](../1.Product_Requirements/a.Requirements/FR-017-age-based-access.md)                                                                                 | Built in part       | To write, no. 9  |
| Legal pages and contact        | Terms, privacy, cookies and contact form             | `/terms`, `/cookie`, `/contact`  | [REQ-2025-01-20-001](../1.Product_Requirements/a.Requirements/REQ-2025-01-20-001-terms-and-conditions.md)                                                                                                                             | Built               | To write, no. 10 |
| FAQ                            | Answers to common questions, such as what a Vibe is  | `/faq` (planned)                 | [FR-019](../1.Product_Requirements/a.Requirements/FR-019-help-and-visual-language.md)                                                                                                                                                 | Accepted, not built | When planned     |
| Backoffice                     | Administration, reports and legal values             | Separate app (`apps/backoffice`) | [FR-008](../1.Product_Requirements/a.Requirements/FR-008-admin-and-rbac.md)                                                                                                                                                           | Built               | To write, no. 11 |

## Shared rules for all features

Decided by the product owner on 2026-12-30 ([ADR-084](../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-084-library-nods-calendar-and-live-workout.md), [FR-019](../1.Product_Requirements/a.Requirements/FR-019-help-and-visual-language.md)). Neither is built yet.

- **Icon library:** every icon comes from one library, so the same icon always means the same thing. Most icons already come from Lucide. The proposal is one shared list in `packages/ui` that names each icon by its meaning (for example "reschedule"), including the nod and Vibe icons, and a check that stops icons from anywhere else.
- **FAQ page:** a page like the legal pages. Each question is a title that opens to show its answer. The app's own questions and answers are translated into all five languages.

## Rules for feature documents

1. Use [TEMPLATE.md](./TEMPLATE.md), and add the document to this index.
2. Describe the running app, not older documents. Where they disagree, list the difference for the product owner to decide; don't change either one silently.
3. Mark who decided what. A proposal becomes a rule only when the product owner accepts it.
4. A pull request that changes a feature updates its document and the date it was last checked.
