# ADR-047: The database as the live source of app text

**Date:** 2026-12-03
**Status:** Accepted (implementation deferred past the MVP, 2026-12-03)
**Author:** FitVibe team (drafted with Claude)
**Cross-References:** NFR-006 (i18n), ADR-011 (hybrid i18n), ADR-032 and ADR-035 (legal publication snapshots), MVP plan decisions D9, `apps/frontend/src/i18n/config.ts`, `apps/frontend/src/services/translations.api.ts`, `apps/backend/src/modules/translations/`, `apps/backend/src/db/seeds/006_translations.ts`

---

## Context

The Backoffice has a Translations page where administrators edit app text in all five languages (en, de, el, es, fr). Those edits do not reach athletes.

- **The app only reads bundled files.** `apps/frontend/src/i18n/config.ts` imports `apps/frontend/src/i18n/locales/<language>/*.json` at build time (`common`, `auth`, `cookie`, plus `terms` and `privacy` for the legal pages).
- **Nothing in the frontend calls the translations API.** `apps/frontend/src/services/translations.api.ts` exists but no module imports it.
- **The database copy is seeded from the same files.** `006_translations.ts` reads the locale files, including `terms` and `privacy`, into the `translations` table. The public route `GET /api/v1/translations/:language` serves that table, and the admin routes edit it.
- **One exception.** When an administrator edits a measurement label, `translations.service.ts` also writes it to `measurement_attributes`, so those labels do change for athletes.
- **Legal texts have their own authority.** Terms and Privacy versions are immutable publication snapshots (ADR-032, ADR-035). Editing them as ordinary translation rows would bypass that.
- **The Translations page is heavy.** It loads all ~8,350 rows in 17 requests per visit, against the `translations_list` limit of 60 per minute per address. The limiter counts per address and per process, not per user.

The result is a Backoffice feature that looks like it works but changes nothing, and two copies of the same text that drift apart.

## Decision

The database becomes the live source of app text, layered on top of the bundled files.

1. **Bundled text renders first.** The app keeps loading the bundled locale files, so the first paint, the sign-in page and the app with the API down behave as today. Nothing waits on the network to show text.
2. **A database overlay applies on top.** After the bundle loads, the frontend fetches the overlay for the active language and merges it over the bundled resources (i18next `addResourceBundle` with deep merge and overwrite). Only keys whose value differs from the bundled file need to be sent.
3. **Versioned per language, cached.** Each language has a version that changes whenever a row in it changes. The overlay response carries that version as an `ETag`, and a request with a matching `If-None-Match` returns `304 Not Modified`. Edits reach athletes on their next page load; there is no push.
4. **Legal texts stay out.** The `terms` and `privacy` namespaces are served only through the legal publication snapshots. The overlay never includes them, and the Backoffice no longer offers them for editing.
5. **New keys sync without overwriting edits.** A sync step adds keys that are new in the files and leaves values an administrator has edited untouched. Today the seed reads the files; the sync replaces "re-seed" as the way new keys reach the database.
6. **The Translations page is redesigned with this work.** It pages, searches and filters on the server instead of loading every row. The limiter question (per address, per process) is settled then.

### Implementation is deferred past the MVP (D9)

Decided on 2026-12-03. NFR-006 is Done and app text works from the bundled files in all five languages, so the MVP's core loop doesn't depend on live edits. Until this work is scheduled:

- app text changes through the locale files and a release, as today;
- Backoffice edits to app text do not reach athletes, except measurement labels;
- the Translations page stays as it is.

## Consequences

- **Frontend:** an overlay fetch and merge in `i18n/config.ts` after the bundle, keyed by language and version. A failed fetch is ignored, so the bundled text stays. Lighthouse budgets must hold, so the overlay must not delay the largest paint.
- **Backend:** an overlay read per language with a version and `ETag` (`304` when unchanged); a version that changes on every create, update, bulk update and delete; `terms` and `privacy` excluded from the overlay and from editing.
- **Database:** a per-language version (a column or a small table, updated in the same transaction as the row change); an "edited by an administrator" marker on rows so the sync can tell edited values from seeded ones.
- **Tests:** an edit shows after a reload; the app works with the API down; a `304` on an unchanged version; legal namespaces are refused; the sync adds new keys and keeps edited values; Lighthouse budgets hold.
- **Docs:** the translations API goes into `openapi.json` (it is missing today); ADR-011's static-only rollout note points here.

## Alternatives Considered

| Option                                   | Description                                       | Reason Rejected                                                                                                                                       |
| ---------------------------------------- | ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Database only                            | Load all text from the API at start               | Every first paint would wait on the API, the app would break with the API down, and the Lighthouse budget already sits within about 100 ms of failing |
| Files only, remove the Backoffice editor | Drop the `translations` table and page            | Administrators lose the ability to fix text without a release, which the Backoffice was built for                                                     |
| Edit legal texts as translation rows     | Treat `terms` and `privacy` like other namespaces | Bypasses the immutable publication snapshots (ADR-032, ADR-035)                                                                                       |
| Build it in the MVP                      | Schedule the overlay now                          | Not needed for the core loop; NFR-006 is Done; recorded as a deferral instead (D9)                                                                    |

## References

- `apps/frontend/src/i18n/config.ts` (bundled loading)
- `apps/backend/src/modules/translations/translations.routes.ts` (public `GET /:language`, admin routes)
- `apps/backend/src/db/seeds/006_translations.ts` (seed from locale files)
- PR #715 (server-side paging of translation keys), closed 2026-12-02
- MVP plan, section 5 "Translations" and decision D9

## Status Log

| Version | Date       | Change                                                            | Author                     |
| ------- | ---------- | ----------------------------------------------------------------- | -------------------------- |
| v1.0    | 2026-12-02 | Decided in principle (draft on a local branch, never pushed)      | FitVibe team (with Claude) |
| v1.1    | 2026-12-03 | Rewritten and accepted; implementation deferred past the MVP (D9) | FitVibe team (with Claude) |
