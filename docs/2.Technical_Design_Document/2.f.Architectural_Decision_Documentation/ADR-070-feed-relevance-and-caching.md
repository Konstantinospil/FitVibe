# ADR-070: Feed Relevance, Caching and Comment Page Size

**Date:** 2026-12-26
**Status:** Accepted (2026-12-26)
**Author:** FitVibe team (drafted with Claude)
**Cross-References:** FR-011, US-3.1-AC03, US-3.1-AC04, US-3.4-AC02, ADR-052, ADR-053, Issue #366

---

## Context

Closing #366 meant comparing the US-3.x criteria with the code. Three didn't match:

- `sort=relevance` was accepted, but sorted by date.
- The feed was to be cached for 30 seconds in NGINX. No cache was ever configured.
- Comments were to come 20 per page. The API returns 50, and the app asks for 50.

## Decision

1. **Relevance ranks the search text by where it matches:** the workout's title, then its exercises, then the athlete's alias or display name. Within each, a whole match comes first, then one at the start, then one elsewhere. A workout takes its best match. Capital letters don't matter.
2. **Equal matches are sorted by date**, newest first. So is a relevance request without a search text. Date stays the default sort.
3. **The feed is not kept in a shared cache.** Each answer depends on the athlete: blocks, follows, and their own nods and bookmarks. A shared copy could show one athlete's feed to another. The target of p95 ≤400 ms stays.
4. **Comments come 50 per page**, at most 200. The criterion follows the code.

## Consequences

- Ranking runs in PostgreSQL when the feed is read. It needs no migration, extension or index.
- Every matching workout is ranked before a page is cut. For a private group that is small; a large installation would need a text index.
- There is no stemming and no tolerance for typing errors: "squats" doesn't find "Squat".
- Home has no search field yet, so relevance is available through the API only.

## Alternatives Considered

| Option                              | Reason rejected                                                                                   |
| ----------------------------------- | ------------------------------------------------------------------------------------------------- |
| Drop relevance for the MVP          | The owner wants it                                                                                |
| PostgreSQL full-text search         | Needs one language per text, but athletes write in five, and it doesn't match parts of a word     |
| Trigram similarity (`pg_trgm`)      | Needs an extension on every server, and its scores are hard to explain                            |
| Cache the feed per athlete in NGINX | Few repeated hits in 30 seconds, and a block or a workout no longer shared would take effect late |
