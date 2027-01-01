# Legal Review Notice

**Status:** no review by a lawyer is on record yet.

FitVibe's legal texts were not written by a lawyer. They are drafts, not legal advice. **Before they apply to real users, a lawyer who is qualified in the relevant jurisdiction must verify that they are correct, complete and enforceable.** This repository, its tests and its automated checks can't replace that review.

## What needs the review

- The Terms and Conditions, the Privacy Policy and the Cookie Policy, in every language in which they are published. Their text is in the database alone: the Legal page of the Backoffice shows and changes it ([ADR-086](../2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-086-structure-of-legal-texts-in-the-backoffice.md)). A translation needs its own check, because legal terms rarely match word for word.
- Legal texts inside the app: consent dialogs, age notices, registration notes and emails about them.
- The operator's details (in Germany, the Impressum).
- Values with a legal effect, such as minimum ages and how long data is kept. The texts must state the same values that the software applies.
- The [Data Map](Data_Map.md), as the basis for the Privacy Policy.

## Which jurisdiction is relevant

At least these, and usually more than one:

- the country where the operator is established;
- every country where FitVibe is offered. Consumer protection and data protection law often follow the user's country, whatever the terms say;
- the country whose law the terms choose.

One review can't cover all countries. Before FitVibe opens in another country, a lawyer for that country checks the texts again.

## When to repeat it

- before the first release to the public, and before opening in another country;
- before publishing a material change of a legal text or a value with a legal effect;
- when a feature collects a new kind of personal data, or uses existing data for a new purpose;
- when the law changes.

## Record of reviews

Add one line for each review. Keep the lawyer's opinion itself outside this repository, because it is confidential.

| Date     | Jurisdiction | Reviewed texts and versions | Reviewer | Outcome |
| -------- | ------------ | --------------------------- | -------- | ------- |
| None yet |              |                             |          |         |

## Known points for the first review

Collected in [#741](https://github.com/Konstantinospil/FitVibe/issues/741). These stand out in the current texts:

- **Governing law:** section 12 of the terms chooses the State of Delaware, USA.
- **Contact:** the texts name addresses at `fitvibe.example.com`, a domain that can't receive mail.
- **Age:** the texts say 13. Article 8 GDPR sets 16 for consent to online services unless a country lowers it, and FitVibe has no step for a parent's consent.
- **Deletion:** the privacy policy says that a deleted account is typically erased after 7 days. The software's default is 15 minutes.
- **Audit logs:** the privacy policy says that they are kept for a limited time, for example 180 days. The scheduled clean-up doesn't delete them.
