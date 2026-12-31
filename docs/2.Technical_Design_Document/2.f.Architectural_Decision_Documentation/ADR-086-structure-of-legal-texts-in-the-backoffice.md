# ADR-086: Legal Officers Change the Structure of Legal Texts

**Date:** 2026-12-31
**Status:** Accepted (2026-12-31, by the product owner)
**Author:** FitVibe team (drafted with Claude)
**Cross-References:** ADR-032, ADR-080, US-19.4, US-19.5

---

## Context

Since ADR-080 a legal officer edits each passage of the legal texts in the Backoffice. A lawyer who wants a new clause, or wants one removed, still needed a developer, because the parts of a document came from JSON files in the code.

The order of the parts was also not safe. Published texts were stored as `jsonb`, and PostgreSQL sorts the keys of a `jsonb` object. The app shows a section's parts in stored order, so after a publication a label such as "Controller" could stand apart from its value, and table columns could change places.

## Decision

1. **All languages change together.** Adding, removing or moving a part applies to all five languages at once, so the documents stay in step.
2. **A new part starts empty, and an empty text can't be published.** The Backoffice shows how many texts each language misses.
3. **What can be changed:** sections, paragraphs (also before the first section), lists, list items and table rows. The title, the headings, the columns of a table, the last section, the last item of a list and the last row of a table stay. The server decides what is possible and tells the Backoffice.
4. **Headings number themselves.** Where a document numbers its sections (terms, privacy policy), every change numbers them again. The cookie policy has no numbers and gets none.
5. **The first change copies the draft into the database.** Until then a draft is the text that comes with the app plus the translations. From then on, `legal_draft_revisions` holds the document in all languages, and a new text in the code or on the Translations page no longer changes it.
6. **Each change is a revision.** The last 50 changes of a document can be taken back one after the other. A change names the revision it started from; if someone else was faster, it is refused and nothing is overwritten.
7. **Order survives storage.** Drafts and published texts are stored as `json`, which keeps the order.
8. **Labels of the app stay where they are.** `cookie.json` also holds the texts of the cookie dialog. They are listed apart, are saved as translations, and change in the app without a publication, as before.

## Consequences

- **Database:** migration `202612310001_create_legal_draft_revisions` adds the table and turns `legal_document_snapshots.content` into `json`. Texts published before get their order back where the checksum from their publication proves the result. Any other text stays as it is; publishing the document again puts it in order.
- **Backend:** `POST /legal/drafts/{documentType}/structure` and `/undo`; `GET /legal/drafts/{documentType}/{language}` returns the parts as a tree. All need the role `legal_officer`, and every change is in the audit log. A removal records the removed texts in every language.
- **Changed texts in the code:** once a document was changed in the Backoffice, a release can't change it anymore. A developer who changes a legal text has to tell the legal officer.
- **Published versions don't change.**
- **References to a section number** inside a text are not adjusted. The texts have none today.

## Alternatives Considered

| Option                                      | Reason Rejected                                                                     |
| ------------------------------------------- | ----------------------------------------------------------------------------------- |
| Upload a whole document per language        | Languages drift apart, and values in a text (ADR-080) are easily lost               |
| A free text editor with formatting          | The app would have to clean and show HTML, and no part could be compared or audited |
| Structure per language                      | Readers in different languages would accept different documents                     |
| Keep `jsonb` and store positions as numbers | Every reader of a document would have to sort it first                              |

## Evidence

- `tests/backend/modules/legal/legal.structure.test.ts`, `tests/backend/modules/legal/legal.drafts.test.ts`
- `tests/backend/integration/legal-structure.integration.test.ts`
- `tests/backoffice/e2e/legal.spec.cjs`, `tests/backoffice/real/legal-publication.spec.cjs`
