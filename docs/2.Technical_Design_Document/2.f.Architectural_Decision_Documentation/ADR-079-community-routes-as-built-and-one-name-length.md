# ADR-079: Community Routes as Built, and One Length for Names

**Date:** 2026-12-28
**Status:** Accepted (2026-12-28, by the product owner)
**Author:** FitVibe team (drafted with Claude)
**Cross-References:** #808 (C1), #2, #13, #16, #17, #349, ADR-055, ADR-070, ADR-075, US-1.1-AC02, US-3.3-AC04, US-3.6-AC01, US-3.7-AC01

---

> **Amended by [ADR-084](./ADR-084-library-nods-calendar-and-live-workout.md) (2026-12-30):** the bookmark routes are removed when the nod replaces the bookmark. Not built yet (US-3.12).

## Context

The audit of closed issues (#808) found criteria whose wording had been changed to match the code, without a recorded decision. It also found two limits for the same value: a name could have 50 characters at registration, but at most 32 in Settings.

## Decision

1. **The routes and page sizes stay as built.** The criteria keep their current wording.

   | Criterion   | First version (2025)                                                                            | Applies now                                                                                                                                            |
   | ----------- | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
   | US-3.3-AC04 | `GET /users/me/bookmarks`, with pages                                                           | `GET /feed/bookmarks`, 50 per page, at most 100                                                                                                        |
   | US-3.6-AC01 | Public sessions are copied through `POST /sessions/:id/clone` or `POST /feed/session/:id/clone` | Only `POST /feed/session/:id/clone` copies someone else's session. `POST /sessions/:id/clone` copies the athlete's own and answers `404` for any other |
   | US-3.7-AC01 | One route, `POST /feed/report`                                                                  | `POST /feed/item/:feedItemId/report` for workouts and `POST /feed/comments/:commentId/report` for comments                                             |

2. **A name has 3 to 32 characters everywhere:** at registration, in Settings and when an administrator creates an account. One schema (`usernameSchema`) and one pair of limits (`AUTH_SECURITY_POLICY.account.aliasMinLength` and `aliasMaxLength`) define it.
3. **Longer names from before stay.** Nobody is renamed. Their owners can sign in and edit everything else, and only a new name must fit the limit.

## Consequences

- **Backend:** registration and the creation of accounts refuse 33 characters or more.
- **Frontend:** registration suggests a name from the email address and shortens it to 32 characters. The help texts name the new limit in all five languages; a contract test compares them with the server.
- **Database:** no migration. The column takes longer names, because existing ones stay.
- Followers, links and mentions that use an existing longer name keep working.

## Alternatives considered

| Option                                  | Why not                                                                      |
| --------------------------------------- | ---------------------------------------------------------------------------- |
| Restore the original routes             | It would change a working API and the app for no benefit to athletes         |
| 50 characters in both places            | Long names don't fit in cards and lists; US-1.1-AC02 has always asked for 32 |
| Shorten existing names to 32 characters | It would change names that others know, and could create duplicates          |

## Evidence

- `tests/backend/integration/email-first-registration.integration.test.ts`: 32 characters are accepted, 33 are not
- `tests/backend/integration/profile-editing.integration.test.ts`: the limit in Settings, and an earlier longer name
- `tests/backend/contract/frontend-limits.contract.test.ts`: the same limits in the app and its texts
