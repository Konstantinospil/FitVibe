# ADR-047: Server-side paging of translation keys

**Date:** 2026-12-01
**Status:** Accepted
**Author:** FitVibe team (drafted with Claude)
**Cross-References:** ADR-015 (API design and i18n hybrid), PR #713 (four Lighthouse runs per route), PR #714 (CI run where the backoffice Lighthouse check failed), `translations_list` rate-limit policy

---

## Context

The backoffice Translations page downloaded every active translation row on each visit, 500 rows per request, then grouped, filtered, sorted and paged the keys in the browser. With about 8,350 rows that is 17 requests per visit.

`GET /translations` is limited to 60 requests per minute per address (`translations_list`). After #713 raised the Lighthouse runs per route from 3 to 4, the fourth backoffice run of `/translations` got HTTP 429, and the E2E job failed. An administrator who opens the page a few times a minute hits the same limit. The page also grows slower as translations are added.

The page shows **keys**, not rows: one line per `namespace` + `key_path`, with every language's value, and its filters work per key (has an active value in a language, misses a language). Paging rows on the server would split a key's languages across pages, so the server has to page keys.

The project's options were: page on the server, ask for bigger pages (9 requests instead of 17), or space out the Lighthouse runs. The owner chose server-side paging on 2026-12-01.

## Decision

1. **New endpoint `GET /api/v1/translations/keys`** (admin only, `requireAccessToken` + `requireRole("admin")`). It returns one page of keys, each with all of its active rows:
   - `data`: `[{ namespace, key_path, translations: TranslationRecord[] }]`, with rows sorted by language;
   - `pagination`: `{ total, limit, offset }`, where `total` counts keys. This matches the envelope `GET /translations` already uses.
2. **Filters apply per key, and only active rows count:**
   - `namespace`: exact match;
   - `keyPath`: the key path contains the text (case-insensitive);
   - `search`: the key path or **any** active value contains the text, and the key then returns all of its languages, not only the matching row;
   - `language`: the key has an active value in that language;
   - `incompleteOnly`: the key lacks an active value in a language that some active row uses. That is the same language set `GET /translations/metadata` reports, so the page's dot and the filter agree.
3. **Order and size.** Keys are sorted by namespace, then key path. `limit` runs from 1 to `TRANSLATION_KEY_PAGE_LIMITS.max` (100) and defaults to 50; `offset` is counted in keys.
4. **Query shape.** One grouped query (`GROUP BY namespace, key_path` with `HAVING` filters) gives the page and, as a subquery, the total. A second query loads the active rows of the page's keys. The existing partial unique index on `(namespace, key_path, language) WHERE deleted_at IS NULL` serves both, so no migration is needed.
5. **Rate limit.** The endpoint shares the `translations_list` bucket. A visit now costs one request, and no new policy entry is added.
6. **Route order.** `/keys` is declared before the public `/:language` route, so "keys" is never read as a language code.
7. **Backoffice page.** The page asks for one page of keys at a time (`BACKOFFICE_LIST_CONFIG.pageSize`). Text filters are debounced (`useDebouncedValue`, shared with Audit Logs), and a new text filter starts on the first page in the same render, so each search sends one request. The edit dialog asks only for the edited key's versions (`namespace` + `keyPath`, deleted rows included) instead of the first 1,000 rows of the namespace, which could miss the key in a large namespace.

## Consequences

- A visit to `/translations` is one request instead of 17, so the backoffice Lighthouse check and administrators stay inside the rate limit, and the page no longer slows down as translations grow.
- `GET /translations` (rows) is unchanged and still serves the edit dialog and other callers.
- **Behaviour change in search:** a key found by one language's value now shows all of its languages. Before, it showed only the matching rows, so a matched key could look incomplete when it wasn't.
- Sorting moves from the browser's `localeCompare` to PostgreSQL's collation. For the ASCII key paths in use, the order is the same.
- The Lighthouse readiness contract for `/translations` now waits for `/api/v1/translations/keys`.
- The translations API is not described in `openapi.json` yet, for this endpoint or the existing ones (part of the API spec drift in the MVP plan). The contract is recorded here and in the API design document until that is done.
