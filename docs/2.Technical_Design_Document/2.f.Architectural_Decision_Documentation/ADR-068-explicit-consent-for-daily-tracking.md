# ADR-068: Explicit consent for daily tracking data

**Date:** 2026-12-25
**Status:** Accepted (2026-12-25)
**Author:** Claude, at the owner's request
**Cross-References:** FR-018, FR-017, NFR-002, ADR-065 (daily tracking), ADR-054 §8 (age-based access), ADR-032 and ADR-035 (legal publications), `docs/5.Policies/Data_Map.md`, `docs/5.Policies/Privacy_Policy.md`

This is an engineering proposal, not legal advice. A data protection lawyer or officer should confirm it before the release to `main`.

---

> **Changed by [ADR-080](ADR-080-legal-values-and-texts-in-the-backoffice.md) (2026-12-29):** the age of consent is `tracking_consent_age_years`, changed on the Legal page of the Backoffice. Raising it pauses athletes below it.

## Context

Milestone 2 adds three kinds of personal data: Journal entries (mood, stress, sleep quality), fasts, and weight imported from a file. No document states a legal basis for them.

- GDPR Article 9 gives data concerning health special protection. The EU Court of Justice reads that term broadly (C-21/23, Lindenapotheke, 4 October 2024): it is enough that a person's health can be inferred from the data.
- EU data protection authorities said in 2015 that lifestyle and wellbeing apps can process health data, and that explicit consent will most likely be needed. That guidance predates the GDPR.
- FitVibe's own privacy policy (section 3) promises explicit consent where special categories are collected.
- The server is in Germany. For consent to online services, Article 8 sets the age at 16 unless a country lowers it. Germany has not.
- FitVibe's documents disagree on age: registration accepts 13 and over, while the terms and the privacy policy say 16. FR-017 has no parental consent flow.
- The existing consent module covers cookies per browser, and legal acceptances cover whole documents. Neither records an athlete's consent to one kind of data.

---

## Decision

1. **Treat Journal entries, fasts, imported weights and, since 2026-12-27, progress photos (ADR-071) as health data.** The legal basis is explicit consent: GDPR Article 6(1)(a) with Article 9(2)(a).
2. **Ask once, before the first use.** One consent covers daily tracking. It names the data, the purpose and how to withdraw. It is separate from the terms and the privacy policy, and nothing is ticked in advance.
3. **Refusing changes nothing else.** Planning, logging and all other features keep working.
4. **The server enforces it.** Without consent, creating or changing this data answers `403` with its own code. Reading, exporting and deleting always stay possible.
5. **Withdrawing is as easy as consenting**, in Settings under Privacy. The dialog offers the data export first; confirming deletes the Journal entries, the fasts, the imported weights and all progress photos with their image files. If a file can't be deleted, nothing is withdrawn and the app says that it didn't work.
6. **Consent needs a date of birth showing 13 or older.** Without one, the Journal and the weight import aren't offered. Fasting stays 18 and over (FR-017). The owner set 13 on 2026-12-25, the app's minimum age; the proposal was 16. See the risk under Consequences.
7. **Consent is recorded as history.** A new table holds the athlete, the purpose, the version of the text, and when it was given and withdrawn. It is part of the data export and is erased with the account. Each change is audit-logged without any health values.
8. **Admins get no access** to Journal entries or fasts. This is already the case.

---

## Consequences

**Positive**

- The basis matches what the privacy policy already promises.
- Journal and fasts aren't on `main` yet, so no released data lacks consent.

**Negative**

- It is new work in the database, backend, frontend and five languages, with a requirement and acceptance criteria first (F6 in `claude/fix_plan.md`).
- Accounts without a date of birth can't use the Journal until they add one.
- **Legal risk of the age of 13:** Article 8 GDPR sets 16 for consent to online services unless a country lowers it, and Germany has not. Under it, the consent of an athlete aged 13 to 15 needs a parent's consent or authorisation, and FitVibe has no such step. For these athletes the legal basis may therefore be missing. A lawyer or data protection officer should confirm the age before the release to `main`. The age is one setting, `account.trackingConsentAgeYears`.

**Release rule:** this doesn't block `feature` → `dev`. It does block `dev` → `main`.

---

## Open

- **Older data of the same kind:** body measurements, the weight in the profile and heart rate per set. The same reasoning probably applies. They are older than this work, so they need their own issue.
- **Telling imported weights apart (solved):** the import marks its values (`bio_attribute_values.is_imported`), and withdrawing deletes those. Weights imported before the mark can't be told apart from typed ones and stay.
- **Minimum age (decided 2026-12-25):** 13. The drafts of the terms and the privacy policy follow; the admin publishes them.
- **Parental consent for ages 13 to 15:** not planned; depends on the legal review above.
- **Impact assessment:** have the legal reviewer decide whether a data protection impact assessment is needed.

---

## Extension to Progress Photos (2026-12-27)

ADR-071 brings progress photos back under this consent. The text has a new version (`2026-12-27`), so athletes who already agreed are asked once more before they save something new. What they saved before stays visible and can be deleted without agreeing again. The data export contains the images. The legal review of the age (13) now also covers body photos.

---

## Alternatives Considered

| Option                             | Description                     | Reason Rejected                                                               |
| ---------------------------------- | ------------------------------- | ----------------------------------------------------------------------------- |
| Performance of a contract          | Treat it like workout logs      | Article 9 has no contract exception for health data                           |
| Legitimate interests               | Rely on the operator's interest | Not an exception under Article 9 either                                       |
| Consent through the privacy policy | One acceptance for everything   | Not specific, and refusing would block the whole app                          |
| Treat it as ordinary wellness data | No consent                      | Conflicts with the broad reading of health data and with the app's own policy |
| Remove the features                | No Journal or fasting           | The owner put them in Milestone 2 (ADR-063)                                   |

---

## References

- Court of Justice, press release on C-21/23: https://curia.europa.eu/jcms/upload/docs/application/pdf/2024-10/cp240159en.pdf
- Quotation from the judgment and analysis: https://haerting.de/en/insights/the-handling-of-sensitive-data-in-online-shops-as-a-consequence-of-ecj-case-law/
- 2015 guidance on health data in lifestyle apps, summary: https://huntonak.com/media/legal/1944_clarifications-scope-health-data-via-lifestyle-apps.pdf
- GDPR Article 8, text: https://gdpr.algolia.com/gdpr-article-8
- Children's consent in Germany: https://childreninthedigitalworld.twobirds.com/home/germany

---

## Status Log

| Version | Date       | Change                                                              | Author |
| ------- | ---------- | ------------------------------------------------------------------- | ------ |
| v0.1    | 2026-12-25 | Provisional suggestion                                              | Claude |
| v1.0    | 2026-12-25 | Accepted by the owner                                               | Claude |
| v1.1    | 2026-12-25 | Consent age 13 instead of 16, set by the owner; legal risk recorded | Claude |
| v1.2    | 2026-12-27 | Progress photos covered (ADR-071), new text version                 | Claude |
