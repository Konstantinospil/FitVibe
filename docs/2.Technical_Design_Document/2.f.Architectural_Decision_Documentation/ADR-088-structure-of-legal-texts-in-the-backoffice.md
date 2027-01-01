# ADR-088: Legal Officers Own the Legal Texts and Their Structure

**Date:** 2026-12-31
**Status:** Accepted (2026-12-31, points 5 and 8 on 2027-01-01, by the product owner)
**Author:** FitVibe team (drafted with Claude)
**Cross-References:** ADR-032, ADR-047, ADR-080, US-19.4, US-19.5

---

## Context

Since ADR-080 a legal officer edits each passage of the legal texts in the Backoffice. A lawyer who wants a new clause, or wants one removed, still needed a developer, because the parts of a document came from JSON files in the code.

The order of the parts was also not safe. Published texts were stored as `jsonb`, and PostgreSQL sorts the keys of a `jsonb` object. The app shows a section's parts in stored order, so after a publication a label such as "Controller" could stand apart from its value, and table columns could change places.

The same text had several homes: locale files, rows on the Translations page, Markdown copies in `docs/5.Policies`, and the published versions. Nobody could tell which one a lawyer had checked.

## Decision

1. **All languages change together.** Adding, removing or moving a part applies to all five languages at once, so the documents stay in step.
2. **A new part starts empty, and an empty text can't be published.** The Backoffice shows how many texts each language misses.
3. **What can be changed:** sections, paragraphs (also before the first section), lists, list items and table rows. The title, the headings, the columns of a table, the last section, the last item of a list and the last row of a table stay. The server decides what is possible and tells the Backoffice.
4. **Headings number themselves.** Where a document numbers its sections (terms, privacy policy), every change numbers them again. The cookie policy has no numbers and gets none.
5. **The database holds the only copy.** `legal_draft_revisions` is the single source of the legal texts, and only the Legal page changes them. The locale files, the Translations page and `docs/5.Policies` no longer hold any of it.
6. **Each change is a revision.** Changes can be taken back one after the other, down to the text that the database started with. A change names the revision it started from; if someone else was faster, it is refused and nothing is overwritten.
7. **Order survives storage.** Drafts and published texts are stored as `json`, which keeps the order.
8. **The cookie dialog is part of the cookie policy.** Visitors decide by its texts: title, introduction, the name and description of each category, and the buttons. They are edited in the draft of the cookie policy and published with it, so each stored choice names the version of the texts that the visitor could read. Their places are fixed; only the words change. Names of links and the error message for a failed save stay texts of the app.

## Consequences

- **Database:** migration `202612310001_create_legal_draft_revisions` adds the table and turns `legal_document_snapshots.content` into `json`. Texts published before get their order back where the checksum from their publication proves the result. Any other text stays as it is; publishing the document again puts it in order.
- **One import:** the same migration moves the current drafts, with every change made in the Backoffice, into the new table and deletes their rows from `translations`. It reads the starting text from `apps/backend/src/db/fixtures/legal-texts`. That copy exists only so that a new, empty database has a first draft. Nothing else reads it, and changing it changes no existing installation. Rolling the migration back puts the drafts back into `translations`.
- **Reading the dialog:** `GET /consent/cookie-status` also returns the published texts, in the language of `Accept-Language`, so the dialog needs no further request. If the texts can't be read, the app doesn't ask, and optional cookies stay off. A policy published before this change has no dialog of its own; visitors see the texts that moved into the database until the next publication.
- **A changed dialog can ask again:** as with the policy, the legal officer decides at publication whether visitors have to choose again.
- **Versions from before the snapshots** (ADR-032) have no text of their own. They show the text that the database started with, as they did before.
- **Backend:** `POST /legal/drafts/{documentType}/structure` and `/undo`; `GET /legal/drafts/{documentType}/{language}` returns the parts as a tree. All need the role `legal_officer`, and every change is in the audit log. A removal records the removed texts in every language.
- **A developer can't change a legal text anymore.** A feature that needs another wording needs the legal officer.
- **Reading the texts in the repository** is no longer possible. The published versions are public in the app; drafts are on the Legal page.
- **Published versions don't change.**
- **References to a section number** inside a text are not adjusted. The texts have none today.

## Alternatives Considered

| Option                                      | Reason Rejected                                                                     |
| ------------------------------------------- | ----------------------------------------------------------------------------------- |
| Upload a whole document per language        | Languages drift apart, and values in a text (ADR-080) are easily lost               |
| A free text editor with formatting          | The app would have to clean and show HTML, and no part could be compared or audited |
| Structure per language                      | Readers in different languages would accept different documents                     |
| A release overwrites the draft              | A text that no legal officer reviewed could get published                           |
| The dialog as a fourth legal document       | A choice would have to name two versions, and the two could contradict each other   |
| Keep `jsonb` and store positions as numbers | Every reader of a document would have to sort it first                              |

## Evidence

- `tests/backend/modules/legal/legal.structure.test.ts`, `tests/backend/modules/legal/legal.drafts.test.ts`
- `tests/backend/contract/translation-namespaces.contract.test.ts`
- `tests/backend/integration/legal-structure.integration.test.ts`
- `tests/backoffice/e2e/legal.spec.cjs`, `tests/backoffice/real/legal-publication.spec.cjs`
