# ADR-077: No Personal Data in Server Logs, Users Only as a Hash

**Date:** 2026-12-28
**Status:** Accepted (2026-12-28, by the product owner)
**Author:** FitVibe team (drafted with Claude)
**Cross-References:** #808 (C1), #116, #121, #741, ADR-006, ADR-030, ADR-040, ADR-076, NFR-002, NFR-007, US-9.1, US-9.6

---

## Context

US-9.1 and US-9.6 first asked for the user ID in every log line and for a search by user ID. On 2026-09-25 the criteria were changed to "only a one-way hashed identifier", without a recorded decision. The code was not changed.

A check on 2026-12-28 found more than the user ID in the logs:

- addresses with aliases, user IDs and one-time tokens (`/reset-password?token=…`), in the backend, the page server and the web servers;
- the saved values of every failed database query, for example weights and email addresses, because Knex writes them into the error message;
- email recipients, names of uploaded files, job contents and full IP addresses;
- in production, coloured text instead of JSON, which the log search can't read.

## Decision

1. **A user appears in the logs only as `userHash`.** It is an HMAC-SHA-256 of the user ID, shortened to 16 characters. A plain hash would not be enough: anyone with a list of user IDs could compute it.
2. **The key is derived from `TOTP_ENCRYPTION_KEY`** with HKDF and its own purpose label, so no further secret has to be deployed, and the log key says nothing about the original. Without that secret, a random key is used until the next restart: hashes are then less useful, but never guessable.
3. **One place cleans every log line** (`config/log-privacy.ts`), whatever the calling code passes. Unknown identifiers are hashed; only identifiers listed as harmless, such as `requestId` and `sessionId`, stay readable. Secrets, contact details, names and file names are withheld.
4. **Logs name the route, not the address:** `/api/v1/users/:alias/follow`. Without a matching route, only the beginning is kept.
5. **IP addresses are shortened** to their network (`203.0.113.0`, `2001:db8::`).
6. **Failed database queries no longer repeat the values** (`compileSqlOnError: false`).
7. **Every log line is one JSON object,** except while developing.
8. **The web servers follow the same rules** through one shared file, `infra/nginx/log-privacy.conf`. Their error messages can't be cleaned, so only critical ones are written; failed requests are in the access log.
9. **`userHash` is not a label in Loki,** because one value per athlete would be too many (ADR-006). It is found with `| json | userHash="…"`.

## Following up a problem

- **From an athlete to the logs:** `pnpm --filter @fitvibe/backend logs:user-hash <user-id>` prints the hash. It needs the server's secret.
- **From a log line to the athlete:** search the audit log in the database for the `requestId`. The audit log keeps user IDs, because it has to prove who did what, and only authorized people can read it.

## Consequences

- **Database:** no change. The audit log and the sign-in records keep full IP addresses, as listed in ADR-076.
- **Frontend:** no visible change. The page server writes JSON and only the first part of an address.
- **Operations:** the log field `path` is now `route`, `userId` is now `userHash`, `level` is a word, and `time` is readable. The next deployment starts with new log fields. Logs written before keep their contents until they expire.
- **Changing `TOTP_ENCRYPTION_KEY`** also changes all hashes. Lines from before and after can then no longer be connected.
- **A hash is still personal data under the GDPR** (pseudonymous), because FitVibe can connect it to an athlete. The storage period therefore still applies.
- **Not covered:** traces (OpenTelemetry). They are off by default, and their automatic fields contain addresses. They need the same treatment before they are turned on.

## Alternatives considered

| Option                              | Why not                                                                     |
| ----------------------------------- | --------------------------------------------------------------------------- |
| Keep the user ID in the logs        | Contradicts the criteria and NFR-007, and connects each request to a person |
| No identifier at all                | A problem of one athlete could not be followed across requests              |
| Plain SHA-256 of the user ID        | Can be computed from any list of user IDs                                   |
| A separate secret for the logs      | One more secret to deploy and rotate, without more protection               |
| Change every place that logs a user | The next new log line could forget it                                       |
| Remove the IP address from the logs | Attacks from one network could no longer be recognized                      |
