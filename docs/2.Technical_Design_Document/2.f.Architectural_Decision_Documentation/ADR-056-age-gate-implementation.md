# ADR-056: How the age gate is enforced on the server

**Date:** 2026-12-06
**Status:** Proposed
**Author:** FitVibe team (drafted with Claude)
**Cross-References:** ADR-054 §8 (age-based access), ADR-055 (shared building blocks), ADR-052 (reusable workouts), ADR-053 (nods), FR-017, E24, US-24.2-AC01, US-24.2-AC02, US-24.2-AC03, Issues #730, #732, #735, #736

---

## Context

ADR-054 §8 decides _what_ the age rule closes: minors and accounts without a date of birth can't share beyond private, publish, create share links, share workouts publicly or comment. Building it (#732, #735) raised details the ADR and the criteria don't settle:

1. The error code. #732 names it `AGE_RESTRICTED`, but the API's codes have the form `E.<DOMAIN>.<CODE>` (`E.USER.IMMUTABLE_FIELD`, `E.SYSTEM.READ_ONLY`).
2. When someone born on 29 February turns 18 in a common year.
3. Copies that inherit a visibility. Copying a session (`POST /sessions/:id/clone`), repeating it (`POST /sessions/:id/recurrence`) and planning a workout keep the source's visibility unless the request names one. A restricted account copying its own session shared before the gate would share again without asking.
4. Sessions shared before the gate. Completing or reopening a session already set to `public` or `followers` publishes it to the feed (`reconcileSessionPublication`), without a publish request.
5. Where the rule lives, so the read-side filters of #736 use the same rule.

## Decision

### 1. Error code `E.USER.AGE_RESTRICTED`

Every refusal is `403` with code `E.USER.AGE_RESTRICTED` and message `AGE_RESTRICTED`, in the error handler's usual envelope. The product owner chose the repo's code form on 6 December 2026. Nothing is written before the check, so a refused request changes nothing.

### 2. One rule, one owner: `users.age-policy.ts`

- `account.adultAgeYears = 18` sits in `config/security-policy.ts`, next to `minAgeYears` and `maxAgeYears`.
- `latestAdultBirthDate(now)` is today (UTC) minus 18 years, clamped to the end of the month. An account is an adult when its date of birth is on or before that date. A missing or malformed date of birth is restricted.
- So someone born on 29 February becomes an adult on **1 March** in a common year, and on 29 February in a leap year. The clamping matches PostgreSQL's `date - interval '18 years'`, so a SQL filter that compares `profiles.date_of_birth <= :latestAdultBirthDate` gives the same answer as the code.
- The date of birth is read as `YYYY-MM-DD` text formatted by PostgreSQL (`getDateOfBirth`), because `pg` parses a `DATE` as local midnight and the server's time zone would otherwise move the day.
- Gates call `assertAdultAccount`, `assertVisibilityAllowed` (refuses only a requested visibility other than private) or `visibilityForAccount` (for inherited visibilities). No other module computes an age. The read-side filters of #736 pass `latestAdultBirthDate()` into their queries through the shared visibility filters of ADR-055 instead of writing their own date arithmetic.

### 3. Where each gate sits

The checks are in the services, not in route middleware, because whether a request is gated depends on its body (a visibility) and the same services back more than one route.

| Route                                                           | Gate                                                                                                         |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `POST /sessions`, `PATCH /sessions/:id`                         | A requested `visibility` other than `private` is refused. Sending `private` (stop sharing) is always allowed |
| `POST /sessions/:id/clone`, `POST /sessions/:id/recurrence`     | A requested visibility other than private is refused; see section 4 for an inherited one                     |
| `POST /feed/session/:id/publish`, `POST /feed/session/:id/link` | Refused for a restricted owner (after the ownership check, so others still get `E.FEED.NOT_OWNER`)           |
| `POST /feed/item/:id/comments`                                  | Refused for a restricted author (after the visibility check, so a hidden item stays hidden)                  |
| `PATCH /workouts/:id`                                           | `visibility: "public"` is refused; renaming and making it private stay open                                  |

Reading the feed and the Billboard, nods, bookmarks, copying, follows, deleting one's own comments and every private feature stay open, as ADR-054 §8 says.

### 4. Inherited visibility falls back to private

When a copy would inherit a visibility other than private and the account is restricted, the copy is private. The request isn't refused, because copying stays open to restricted accounts and the athlete didn't ask to share. Adults keep today's behaviour.

### 5. No new publication from a session shared before the gate

`reconcileSessionPublication` publishes a completed `public` or `followers` session only when its owner is an adult. A feed item that already exists is neither retired nor changed: ADR-054 §8 keeps earlier shares and hides them at read time (#736), so they show again at adulthood.

## Consequences

**Positive:**

- One age rule for the code and the SQL filters; the 18th birthday lifts the gate with nothing stored.
- Refusals are predictable for the frontend (#738): one status and one code on every gated route.
- No path shares content for a restricted account without an explicit request, and none of those requests succeeds.

**Negative:**

- Each gated request reads the profile's date of birth once. It's a primary-key read, and private visibilities skip it.
- A restricted account that resends an unchanged `public` visibility on a session shared before the gate gets a 403. The app doesn't send visibility on ordinary edits, so this only affects direct API use.
- `users.default_visibility` (Settings' "default visibility") is not gated: no server path applies it to new sessions today. If one is added, it must go through `visibilityForAccount`.

## Alternatives Considered

| Alternative                                                                         | Why not                                                                                                    |
| ----------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `AGE_RESTRICTED` as written in #732                                                 | Doesn't match the API's other codes; the product owner chose `E.USER.AGE_RESTRICTED`                       |
| 29 February birthdays count from 28 February                                        | Grants adult features a day early, and doesn't match the `<=` comparison against PostgreSQL's clamped date |
| Route middleware that refuses every request of a restricted account on these routes | Would also refuse `visibility: "private"` (stop sharing) and renames                                       |
| Refuse copies that would inherit a shared visibility                                | Copying is open to restricted accounts; the athlete didn't ask to share                                    |
| Retire a restricted account's existing feed items                                   | ADR-054 §8 hides earlier shares at read time and keeps them                                                |

## References

- ADR-054 §8 and §8a
- `apps/backend/src/modules/users/users.age-policy.ts`
- `tests/backend/modules/users/users.age-policy.test.ts`, `tests/backend/integration/age-based-access.integration.test.ts`

## Status Log

| Version | Date       | Change        | Author                             |
| ------- | ---------- | ------------- | ---------------------------------- |
| v1.0    | 2026-12-06 | Initial draft | FitVibe team (drafted with Claude) |
