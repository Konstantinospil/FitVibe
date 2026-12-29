# ADR-050: No scheduled backups in the MVP, and what account deletion promises

**Date:** 2026-12-03
**Status:** Accepted
**Author:** FitVibe team (drafted with Claude)
**Cross-References:** NFR-002 (Privacy, GOLD), NFR-005 (Availability & Backups, SILVER), E6, US-6.2, US-6.2-AC02, Issues #95, #96, #122, #123, #124, MVP plan decision D3, `apps/backend/src/modules/users/dsr.service.ts`, `apps/backend/src/services/retention.service.ts`, `infra/scripts/backup-database.sh`

---

> **Changed by [ADR-080](ADR-080-legal-values-and-texts-in-the-backoffice.md) (2026-12-29):** both periods named here are now `account_deletion_delay_minutes` and `backup_erasure_days`, changed on the Legal page of the Backoffice.

## Context

NFR-002 (GOLD) says an account deletion reaches backups within 14 days (US-6.2-AC02). Full backup and disaster recovery (#122–#124) were deferred from vNext on 26 November, with the risk of losing test data accepted. The MVP can't verify a backup criterion when it has no backups (D3).

What the code does today:

- **Deletion is scheduled, then purged.** `DELETE /api/v1/users/me` calls `scheduleAccountDeletion`, which sets `deleted_at`, `purge_scheduled_at` (now + `privacy.dsr_purge_delay_minutes`, default 15) and `backup_purge_due_at` (now + `privacy.dsr_backup_purge_days`, default 14), and writes a `delete_scheduled` audit entry. `processDueAccountDeletions` hard-deletes accounts whose purge time has passed.
- **Nothing runs the purge automatically.** `processDueAccountDeletions` runs only inside `runRetentionSweep`, which runs from the `retention.sweep` job or `pnpm retention:run`. Nothing enqueues that job (`retentionJobsService.scheduleSweep` has no caller), the backend has no repeatable-job or cron setup, and no Compose or Kubernetes file runs the script. A deleted account therefore stays in the database until an operator runs the sweep by hand. The same sweep also purges stale idempotency keys, expired auth and refresh tokens, unverified accounts and expired registration intents.
- **`backup_purge_due_at` is only recorded.** No code acts on it.
- **Backups are manual.** `infra/scripts/backup-database.sh` writes encrypted dumps and prunes dumps older than `RETENTION_DAYS` (default 14), but only when it runs. Nothing schedules it. `infra/docker/prod/README.md` tells operators to include the media volume in "server backups".

## Decision

1. **The MVP keeps no scheduled backups, and says so.** The deployment docs state that FitVibe schedules no backups. Deletion is complete when the live-database purge has run.
2. **US-6.2-AC02 applies once scheduled backups exist.** The criterion is amended: while no scheduled backups exist, the evidence is that none are configured and the operator docs say so; once backups are scheduled (NFR-005, #122–#124), deletion must reach them within `privacy.dsr_backup_purge_days` (14 by default), as before. NFR-002's constraint is amended the same way. The criterion stays GOLD.
3. **Operators who take manual backups keep them no longer than 14 days.** A dump made with `backup-database.sh` still holds deleted accounts until it is pruned. Operators keep `RETENTION_DAYS` at or below `privacy.dsr_backup_purge_days`, run the script often enough that its pruning happens, and don't keep copies elsewhere beyond that period. This is documented next to the script and in the production README.
4. **The retention sweep must run on a schedule in the MVP.** Without it, account deletion never completes on its own, which breaks NFR-002's 30-day hard-deletion limit regardless of backups. The sweep is scheduled as part of #96 (account deletion), with a test that a deleted account is purged without manual action and a metric or log line per run.

## Consequences

- **Docs (this change):** NFR-002, US-6.2-AC02 and the AC indexes carry the amended criterion; `infra/scripts/README.md` and `infra/docker/prod/README.md` state that no backups are scheduled and give the 14-day rule for manual ones.
- **Backend (#96):** a scheduler for `retention.sweep` (a BullMQ repeatable job in production per ADR-037, with an in-process timer only for development); a test that a due deletion purges without manual action. `backup_purge_due_at` stays as the date the deletion receipt promises.
- **Frontend (#96):** the deletion confirmation says what happens and when: the account is closed at once and its data removed after the purge delay. It doesn't promise anything about backups.
- **Risk accepted:** losing the server loses all data, as decided when #122–#124 were deferred.
- **When backups arrive:** the scheduled backup must exclude or purge deleted accounts within 14 days, and US-6.2-AC02 is verified then.

## Alternatives Considered

| Option                                 | Description                         | Reason Rejected                                                                             |
| -------------------------------------- | ----------------------------------- | ------------------------------------------------------------------------------------------- |
| Basic backup with deletion propagation | Pull part of #122–#124 into the MVP | More infrastructure for a private, self-hosted MVP whose data-loss risk is already accepted |
| Change NFR-002                         | Remove the backup criterion         | The criterion is right once backups exist; only its timing changes                          |

## References

- `apps/backend/src/modules/users/dsr.service.ts` (`scheduleAccountDeletion`, `processDueAccountDeletions`)
- `apps/backend/src/services/retention.service.ts`, `apps/backend/src/jobs/services/retention-jobs.service.ts`
- `apps/backend/src/modules/system/app-settings.registry.ts` (`privacy.dsr_purge_delay_minutes`, `privacy.dsr_backup_purge_days`)
- ADR-037 (durable production job queue)

## Status Log

| Version | Date       | Change        | Author                     |
| ------- | ---------- | ------------- | -------------------------- |
| v1.0    | 2026-12-03 | Accepted (D3) | FitVibe team (with Claude) |
