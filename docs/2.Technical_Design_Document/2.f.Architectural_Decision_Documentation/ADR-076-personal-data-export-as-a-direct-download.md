# ADR-076: Personal Data Export as a Direct Download

**Date:** 2026-12-28
**Status:** Accepted (2026-12-28, by the product owner; legal confirmation pending in #741)
**Author:** FitVibe team (drafted with Claude)
**Cross-References:** #808 (C1), #30, #95, #741, ADR-068, NFR-002, US-6.1

---

## Context

US-6.1 first asked for an export within 24 hours, with a download link that works for 24 hours. The server has always answered with the file directly. The criteria were rewritten to match on 2026-09-25, without a recorded decision.

The GDPR asks for neither of the two limits. It wants an answer without undue delay, and within one month at the latest (Article 12(3)). For moving data to another service, the EU data protection authorities recommend a direct download (guidelines WP 242).

A check of the export on 2026-12-28 found three gaps: the app offered it only when withdrawing the tracking consent, several kinds of personal data were missing, and nothing pointed to the information that Article 15(1) asks for.

## Decision

1. **The export is downloaded directly, only while signed in.** The server creates it for the answer and keeps no copy and no link. The two 24-hour limits are dropped.
2. **If it can't be created at once,** the athlete gets it without undue delay, and within one month at the latest.
3. **Settings offers it under "Your data".** The dialog that withdraws the tracking consent keeps it too.
4. **It contains everything stored about the athlete.** Every table that refers to a user is exported or named with a reason in `TABLES_NOT_EXPORTED`. A test compares this with the database, so a new table can't be forgotten.
5. **Left out:**
   - secrets such as password hashes, codes, tokens and sign-in identifiers;
   - technical states without meaning for the athlete;
   - data about others: nobody learns from the export that someone blocked or reported them.
6. **It names the privacy policy,** and so does Settings. The policy explains purposes, recipients, storage periods and rights.
7. **At most two downloads an hour per athlete,** not per internet connection, so members of one household don't block each other.

## Consequences

- **Database:** no change.
- **Backend:** new parts are sign-ins (with IP address and browser), the athlete's own actions, accepted legal texts, contact messages with their answers, planned exercise details, earlier point values, chosen measurements, Vibeform settings, and the recovery email and phone. `schemaVersion` is 2.2.0.
- **Frontend:** a panel in Settings. The download has no time limit, because many photos can take longer than other requests.
- **Open in #741:** a legal check of this decision, a process for requests by email, and whether reports about an athlete's content must be disclosed without naming who reported it.

## Alternatives considered

| Option                                        | Why not                                                            |
| --------------------------------------------- | ------------------------------------------------------------------ |
| Prepare the file and send a link for 24 hours | Stores a second copy of health data, which leaks if the link does  |
| Export only what the athlete typed in         | Enough to move to another service, but not for the right of access |
| Create the file in the background             | Needed only if exports become too large for a direct download      |
