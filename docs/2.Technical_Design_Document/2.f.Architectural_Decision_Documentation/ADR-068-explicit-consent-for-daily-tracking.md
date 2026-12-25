# ADR-068: Explicit consent for daily tracking data

**Date:** 2026-12-25
**Status:** Proposed (provisional suggestion; the owner has not accepted it yet)
**Author:** Claude, at the owner's request
**Cross-References:** FR-018, FR-017, NFR-002, ADR-065 (daily tracking), ADR-054 §8 (age-based access), ADR-032 and ADR-035 (legal publications), `docs/5.Policies/Data_Map.md`, `docs/5.Policies/Privacy_Policy.md`

This is an engineering proposal, not legal advice. A data protection lawyer or officer should confirm it before the release to `main`.

---

## Context

Milestone 2 adds three kinds of personal data: Journal entries (mood, stress, sleep quality), fasts, and weight imported from a file. No document states a legal basis for them.

- GDPR Article 9 gives data concerning health special protection. The EU Court of Justice reads that term broadly (C-21/23, Lindenapotheke, 4 October 2024): it is enough that a person's health can be inferred from the data.
- EU data protection authorities said in 2015 that lifestyle and wellbeing apps can process health data, and that explicit consent will most likely be needed. That guidance predates the GDPR.
- FitVibe's own privacy policy (section 3) promises explicit consent where special categories are collected.
- The server is in Germany. For consent to online services, Article 8 sets the age at 16 unless a country lowers it. Germany has not.
- FitVibe's documents disagree on age: registration accepts 13 and over, while the terms and the privacy policy say 16. FR-017 has no parental consent flow.
- The existing consent module covers cookies per browser, and legal acceptances cover whole documents. Neither records an athlete's consent to one kind of data.

---

## Decision (proposed)

1. **Treat Journal entries, fasts and imported weights as health data.** The legal basis is explicit consent: GDPR Article 6(1)(a) with Article 9(2)(a).
2. **Ask once, before the first use.** One consent covers daily tracking. It names the data, the purpose and how to withdraw. It is separate from the terms and the privacy policy, and nothing is ticked in advance.
3. **Refusing changes nothing else.** Planning, logging and all other features keep working.
4. **The server enforces it.** Without consent, creating or changing this data answers `403` with its own code. Reading, exporting and deleting always stay possible.
5. **Withdrawing is as easy as consenting**, in Settings under Privacy. The dialog offers the data export first; confirming deletes the Journal entries, the fasts and the imported weights.
6. **Consent needs a date of birth showing 16 or older.** Without one, the Journal and the weight import aren't offered. Fasting stays 18 and over (FR-017).
7. **Consent is recorded as history.** A new table holds the athlete, the purpose, the version of the text, and when it was given and withdrawn. It is part of the data export and is erased with the account. Each change is audit-logged without any health values.
8. **Admins get no access** to Journal entries or fasts. This is already the case.

---

## Consequences

**Positive**

- The basis matches what the privacy policy already promises.
- Journal and fasts aren't on `main` yet, so no released data lacks consent.

**Negative**

- It is new work in the database, backend, frontend and five languages, with a requirement and acceptance criteria first (F6 in `claude/fix_plan.md`).
- Athletes aged 13 to 15 and accounts without a date of birth lose the Journal. FR-018 currently offers it to every athlete and must change.

**Release rule (proposed):** this doesn't block `feature` → `dev`. It does block `dev` → `main`.

---

## Open

- **Older data of the same kind:** body measurements, the weight in the profile and heart rate per set. The same reasoning probably applies. They are older than this work, so they need their own issue.
- **Telling imported weights apart:** the import saves weights without any mark, and the measurements API has no route to delete a value. The design has to add both a mark and the deletion. Weights imported before that can't be told apart from typed ones.
- **Minimum age:** 13 in the app, 16 in the terms and the privacy policy. One of them has to change.
- **Impact assessment:** have the legal reviewer decide whether a data protection impact assessment is needed.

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

| Version | Date       | Change                 | Author |
| ------- | ---------- | ---------------------- | ------ |
| v0.1    | 2026-12-25 | Provisional suggestion | Claude |
