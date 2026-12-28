# ADR-078: Accepting New Terms After a Refused Sign-In

**Date:** 2026-12-28
**Status:** Proposed (built on `fix/808-closed-issue-gaps`; waiting for the product owner)
**Author:** FitVibe team (drafted with Claude)
**Cross-References:** #808 (B3), #251, #252, #253, #277, #741, ADR-032, US-19.3, NFR-001

---

## Context

After a material version of the terms, `assertTermsRequirementSatisfied` refuses three things with 403 `TERMS_VERSION_OUTDATED`: the sign-in, its second step, and the refresh of a session. The app then opens `/terms-reacceptance`.

Accepting there called `POST /auth/terms/accept`, which demanded an access token. Someone who had just been refused has none, so the answer was 401 and the next sign-in was refused again. Only people whose access token was still valid could accept. Everyone else, admins included, was locked out for good.

No test covered this path. #277 had asked for one.

## Decision

1. **A refused sign-in hands out a pass.** The answer sets the cookie `fitvibe_terms`. It is HttpOnly, sent only to `/api/v1/auth/terms`, and never part of the answer's body or a log line.
2. **Only someone who has proven who they are gets one:** after the right password, after the right second factor if two-factor sign-in is on, or with a valid refresh token. An answer to a wrong password doesn't change.
3. **The pass does one thing.** `POST /auth/terms/accept` takes it in place of an access token. It signs nobody in and opens no other route. A valid access token takes precedence.
4. **It is short-lived.** It works once, for 15 minutes (`AUTH_SECURITY_POLICY.termsAcceptance`). A new one replaces the old one. The database holds only its hash, in `auth_tokens`.
5. **The person signs in again after accepting.** If their session can still be refreshed, it goes on instead.

## Consequences

- **Database:** no migration. `auth_tokens` gets the type `terms_acceptance`; the retention sweep and account deletion already cover the table.
- **Frontend:** the page opens `/` after the acceptance. That shows Home, or the sign-in.
- **Two-factor sign-in:** the refused attempt uses up its code, so the next sign-in needs a new one.
- **Privacy policy:** it doesn't block the sign-in, so it isn't affected.
- **Cookie policy:** the new cookie is strictly necessary and lives for 15 minutes. The legal review (#741) should add it to the list.
- **Until this is released:** don't publish a material version of the terms.

## Alternatives Considered

| Option                                               | Reason Rejected                                                                                                               |
| ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Accept the terms with a field in the sign-in request | The answer to a password with 2FA pending would have to say that terms are missing, which reveals that the password was right |
| Sign the person in and block every other route       | Every route would need the check; one that is forgotten lets people past the terms                                            |
| A signed JWT as the pass                             | It couldn't be used up, and it would share its key with the access tokens                                                     |

## Evidence

- `tests/backend/integration/legal-publications.integration.test.ts`: signed-in, signed-out and two-factor paths; expired, invented, replaced and reused passes.
