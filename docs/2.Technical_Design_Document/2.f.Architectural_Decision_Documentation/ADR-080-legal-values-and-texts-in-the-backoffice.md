# ADR-080: Legal Values and Texts Are Changed in the Backoffice

**Date:** 2026-12-29
**Status:** Accepted (2026-12-29, by the product owner)
**Author:** FitVibe team (drafted with Claude)
**Cross-References:** #741, #730, #808 (A8), ADR-032, ADR-035, ADR-050, ADR-054, ADR-056, ADR-068, FR-008, FR-017, US-19.4, ADR-086 (structure of the texts)

---

## Context

A lawyer has to check FitVibe's legal texts, and the answers will change values: the minimum age, the age of consent, how long data is kept, who the operator is. Until now these values sat in the code, partly twice (server and athlete app), and again as numbers inside the texts of five languages. Every answer of the lawyer would have needed a developer and a release, and text and software could disagree. They did: the privacy policy promised about 7 days until a deleted account is erased, while the software used 15 minutes.

The product owner wants every such value to be reviewed and changed in the Backoffice.

## Decision

The product owner decided points 1 to 4 on 29 December 2026.

1. **Scope: legal values first, business values later.** This step covers the 11 values in `parameters.registry.ts` and the legal texts. Name lengths, comment length and points rules follow in later steps on the same foundation.
2. **Access: a new role `legal_officer`, and superadmins.** A legal officer sees only the Legal page. Ordinary administrators no longer publish legal texts. Only a superadmin gives or takes the role, and the account needs two-factor sign-in.
3. **Approval: directly, with a fresh 2FA code and a reason.** No second person has to approve. Each code works once.
4. **A raised age pauses, it doesn't delete.** Below a raised age of consent, daily tracking can be read, exported and deleted, but takes nothing new until the athlete is old enough. Below a raised minimum age, the same holds for the whole account. Signing in, changing the password, blocking, reporting and contacting support stay open.
5. **Values are versions with a start date.** `parameter_versions` is append-only: a change adds rows, and a planned change can be canceled until it starts. Changes that belong together start together. Each server keeps the values in memory and reloads them every 30 seconds, so a request never waits for the database, and a planned change starts on time on every server.
6. **The code holds limits and a starting value only.** The limits stop typing errors and values that no law allows, for example an age below 13. The minimum age may not exceed the age of consent, nor that the adult age; planned changes count in this check.
7. **Texts quote values by name.** A legal text says `{{minAgeYears}}`, not 13. Publishing puts the values in and freezes the result (ADR-032), so an accepted version always shows what applied then. A text that names an unknown value can't be published. The Legal page says when a published text no longer matches the values or the draft.
8. **The app asks the server.** The athlete app holds no copy of an age. It reads them from the registration options and the consent status.
9. **The app never downloads a draft.** It shows the document that the server returns. The labels of the consent buttons moved from `terms.json` and `privacy.json` to `legalConsent.json`: they belong to the app, not to the document, and the page would otherwise load the text twice.

## Values

| Key                                                             | Start                                               | Limits           | Used by                                          |
| --------------------------------------------------------------- | --------------------------------------------------- | ---------------- | ------------------------------------------------ |
| `min_account_age_years`                                         | 13                                                  | 13–18            | Registration, date of birth, pause of an account |
| `tracking_consent_age_years`                                    | 13                                                  | 13–18            | Consent to daily tracking (ADR-068)              |
| `adult_age_years`                                               | 18                                                  | 18–21            | Adult-only features (ADR-054, ADR-056)           |
| `account_deletion_delay_minutes`                                | 15                                                  | 0–43200          | Erasure of a deleted account                     |
| `backup_erasure_days`                                           | 14                                                  | 1–365            | Date by which backups must forget it (ADR-050)   |
| `unverified_account_days`                                       | 7                                                   | 1–90             | Clean-up of accounts that were never confirmed   |
| `ended_session_days`                                            | 30                                                  | 1–365            | Clean-up of ended sign-in sessions               |
| `operator_name`                                                 | FitVibe                                             | 200 characters   | Legal texts                                      |
| `privacy_email`, `data_protection_officer_email`, `legal_email` | the contact address of the published privacy policy | an email address | Legal texts                                      |

## Consequences

- **Database:** migration `202612290001_create_parameter_versions` adds the table and the role. It moves the governed settings `privacy.dsr_purge_delay_minutes` and `privacy.dsr_backup_purge_days` with their last value, replaces the numbers in legal texts that are already in the database, and moves the button labels to their own namespace.
- **Backend:** `/api/v1/legal/parameters`, `/legal/parameters/changes`, `/legal/drafts`; the existing `/legal/publications` now needs the new role. Every change is in the audit log with old value, new value and reason.
- **Backoffice:** the page Legal has the sections Values, Texts and Publications and replaces Legal publications. A superadmin adds legal officers under Privilege management.
- **After an update:** administrators who published legal texts need a legal officer or a superadmin for it. The first superadmin comes from `pnpm --filter @fitvibe/backend auth:bootstrap-superadmin`.
- **A value alone doesn't change a published text.** The text has to be published again; the page points this out.
- **Backups:** `backup_erasure_days` only records a date. Whoever runs the backups has to keep to it.
- **A deletion that is already scheduled keeps its date.**
- **Not decided here:** which values are right. That needs a lawyer (#741). Open there: the period until deletion, the governing law (Delaware, normal text that can now be edited), the postal address and the Impressum, and how long audit logs are kept. The privacy policy names 180 days, but nothing deletes them.

## Alternatives Considered

| Option                               | Reason Rejected                                                                                                   |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| Environment variables                | Still need an operator and a restart; no history, no reason, no planned start                                     |
| The existing governed settings       | Only for superadmins, no start date, and a role that may change security settings is too much for a legal officer |
| A second person approves each change | Not wanted by the product owner; a small team would block itself                                                  |
| Numbers stay in the texts            | Text and software would drift apart again                                                                         |
| Withdraw consent when the age rises  | Deletes or hides data people may want to export; the pause protects them as well                                  |

## Evidence

- `tests/backend/integration/legal-parameters.integration.test.ts`
- `tests/backend/integration/app-settings-revisions.integration.test.ts`
- `tests/backend/modules/legal/legal.texts.test.ts`, `tests/backend/modules/auth/minimum-age.guard.test.ts`
- `tests/backoffice/e2e/legal.spec.cjs`, `tests/backoffice/real/legal-publication.spec.cjs`
