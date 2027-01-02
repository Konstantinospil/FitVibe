# ADR-089: Session Tokens Name Their Type, Issuer and Audience

**Date:** 2027-01-02
**Status:** Proposed
**Author:** FitVibe team (drafted with Claude)
**Cross-References:** #789, #647, #553, ADR-002, ADR-036, TDD §5.1.1

---

## Context

Access and refresh tokens are signed with the same key. ADR-002 and the TDD ask for an issuer and an audience, but the code set neither, and it never checked which kind of token it got.

So a refresh token, valid for 14 days, worked as an access token on every route that only asks for a sign-in. The short life of access tokens, 15 minutes, could be avoided.

Checking the new claims strictly from the first day would refuse every token issued before the update and sign everybody out.

## Decision

1. **Every token names its type** in `typ`: `access` or `refresh`. Each is refused in place of the other.
2. **Every token names issuer and audience:** `fitvibe` and `fitvibe-api`, as in the TDD. They are constants in `AUTH_SECURITY_POLICY.sessionToken`, not derived from `APP_BASE_URL`, so a new address signs nobody out.
3. **Access tokens are checked strictly at once.** One from before the update is refused with 401, and the athlete app then renews it by itself.
4. **Refresh tokens from before the update stay valid until they expire**, if they name neither issuer nor audience. They already carried `typ`, and each is also checked against its hash in the database. A token that names a wrong issuer or audience is refused.
5. **One function checks each kind.** The refresh service uses `verifyRefresh` instead of its own call.

## Consequences

- **Athletes stay signed in** across the update.
- **The Backoffice doesn't renew tokens by itself**, so administrators who are signed in during the update sign in again once.
- **Rolling back is safe:** the older version ignores the new claims.
- **Later:** the exception in point 4 can go once `REFRESH_TOKEN_TTL_SEC` (14 days by default) has passed after the update.

## Alternatives Considered

| Option                                       | Reason Rejected                                                                |
| -------------------------------------------- | ------------------------------------------------------------------------------ |
| Check everything strictly at once            | Signs everybody out, and protects nothing more: the type is checked either way |
| Accept older access tokens, too, for a while | They can't be told apart by type, and renewing them is automatic               |
| A key for each kind of token                 | Two keys to create, store and rotate for the same effect                       |

## Evidence

- `tests/backend/modules/auth/auth.session-tokens.policy.test.ts`: type, issuer and audience of both kinds, and tokens from before the change.
- `tests/backend/modules/auth/token-type.middleware.test.ts`: a protected route answers 401 to a refresh token.
