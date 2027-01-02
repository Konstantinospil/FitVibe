# ADR-056: How the age gate is enforced on the server

**Date:** 2026-12-06
**Status:** Accepted (2026-12-28, by the product owner)
**Author:** FitVibe team (drafted with Claude)
**Cross-References:** ADR-054 §8 (age-based access), ADR-055 (shared building blocks), ADR-052 (reusable workouts), ADR-053 (nods), FR-017, E24, US-24.2-AC01, US-24.2-AC02, US-24.2-AC03, Issues #730, #732, #735, #736

---

> **Changed by [ADR-080](ADR-080-legal-values-and-texts-in-the-backoffice.md) (2026-12-29):** the adult age is `adult_age_years`, changed on the Legal page of the Backoffice, and no longer in `security-policy.ts`. The rule for computing it is unchanged.

> **Clarified by [ADR-084](./ADR-084-library-nods-calendar-and-live-workout.md) (2026-12-30):** adding an exercise, which is always public, is open to restricted accounts. Bookmarks become nods, which are open to them as well.

## Context

ADR-054 §8 decides _what_ the age rule closes: minors and accounts without a date of birth can't share beyond private, publish, create share links, share workouts publicly or comment. Building it (#732, #735) raised details the ADR and the criteria don't settle:

1. The error code. #732 names it `AGE_RESTRICTED`, but the API's codes have the form `E.<DOMAIN>.<CODE>` (`E.USER.IMMUTABLE_FIELD`, `E.SYSTEM.READ_ONLY`).
2. When someone born on 29 February turns 18 in a common year.
3. Copies that inherit a visibility. Copying a session (`POST /sessions/:id/clone`), repeating it (`POST /sessions/:id/recurrence`) and planning a workout keep the source's visibility unless the request names one. A restricted account copying its own session shared before the gate would share again without asking.
4. Sessions shared before the gate. Completing or reopening a session already set to `public` or `followers` publishes it to the feed (`reconcileSessionPublication`), without a publish request.
5. Where the rule lives, so the read-side filters of #736 use the same rule.
6. How an account without a date of birth adds one (US-24.1, #733, #734), and who sees it. The profile responses carried no date of birth, so Settings couldn't tell whether one was set, and `GET /users/:id` (admins) is built by the same `getMe` as `GET /users/me`.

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

| Route                                                       | Gate                                                                                                         |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `POST /sessions`, `PATCH /sessions/:id`                     | A requested `visibility` other than `private` is refused. Sending `private` (stop sharing) is always allowed |
| `POST /sessions/:id/clone`, `POST /sessions/:id/recurrence` | A requested visibility other than private is refused; see section 4 for an inherited one                     |
| `POST /feed/session/:id/publish`, `POST /share-links`       | Refused for a restricted owner (after the ownership check, so others still get that refusal)                 |
| `POST /feed/item/:id/comments`                              | Refused for a restricted author (after the visibility check, so a hidden item stays hidden)                  |
| `PATCH /workouts/:id`                                       | `visibility: "public"` is refused; renaming and making it private stay open                                  |

Reading the feed and the Billboard, nods, bookmarks, copying, follows, deleting one's own comments and every private feature stay open, as ADR-054 §8 says.

### 4. Inherited visibility falls back to private

When a copy would inherit a visibility other than private and the account is restricted, the copy is private. The request isn't refused, because copying stays open to restricted accounts and the athlete didn't ask to share. Adults keep today's behaviour.

### 5. No new publication from a session shared before the gate

`reconcileSessionPublication` publishes a completed `public` or `followers` session only when its owner is an adult. A feed item that already exists is neither retired nor changed: ADR-054 §8 keeps earlier shares and hides them at read time (#736), so they show again at adulthood.

### 6. Set-once date of birth, shown to its owner only

- `PUT /api/v1/users/me/date-of-birth` with `{ "date_of_birth": "YYYY-MM-DD" }`. It validates with `dateOfBirthSchema`, the registration rule moved into one exported schema (an age within `minAgeYears`–`maxAgeYears`, so never in the future). An invalid date or an extra field gets `422 E.VALIDATION_ERROR`.
- One conditional update (`WHERE date_of_birth IS NULL`) stores it, so two simultaneous requests can't both succeed. When nothing changed: `409 E.USER.DATE_OF_BIRTH_ALREADY_SET`, or `404` without a profile. The profile update keeps refusing the field (`E.USER.IMMUTABLE_FIELD`).
- Audit action `date_of_birth_set` with actor and time and empty metadata, never the date. No state-history row, which would store the date.
- Rate limit `user_date_of_birth`: 5 an hour. The value is set once; the limit only leaves room for retries.
- `profile.dateOfBirth` is added only to the owner's own responses: `GET` and `PATCH /users/me` and the set-once route (`withOwnDateOfBirth`). `getMe`, which also answers `GET /users/:id` for admins, leaves it out; the backoffice (#737) is to show only whether a date is set and whether the account is an adult.
- Settings shows the field only while the account has none, asks for confirmation before saving (the user can't undo it), and then shows the date read-only. It updates the shared profile query (`CURRENT_USER_QUERY_KEY`), so anything reading it, such as the notice of #740, updates without a reload.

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
| Set the date of birth through `PATCH /users/me`                                     | The profile update refuses immutable fields by design; a separate route keeps "once" explicit and testable |
| Add the date of birth to every user view                                            | Admins and other users don't need the date; showing it only to its owner limits who sees personal data     |
| Retire a restricted account's existing feed items                                   | ADR-054 §8 hides earlier shares at read time and keeps them                                                |

## References

- ADR-054 §8 and §8a
- `apps/backend/src/modules/users/users.age-policy.ts`
- `tests/backend/modules/users/users.age-policy.test.ts`, `tests/backend/integration/age-based-access.integration.test.ts`

## Status Log

| Version | Date       | Change                                                                                                                                                                                                       | Author                             |
| ------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------- |
| v1.0    | 2026-12-06 | Initial draft                                                                                                                                                                                                | FitVibe team (drafted with Claude) |
| v1.1    | 2026-12-07 | §6: set-once date of birth, owner-only in responses (#733, #734)                                                                                                                                             | FitVibe team (drafted with Claude) |
| v1.2    | 2026-12-28 | Compared with the code (#808 C7): every gate, code, limit and audit entry is as described. The same module now also holds the age for daily tracking (13, ADR-068) and the adult check for fasting (ADR-065) | FitVibe team (drafted with Claude) |
