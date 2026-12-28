# ADR-037: Require Durable Redis/BullMQ Background Work in Production

**Status:** Accepted  
**Date:** 2026-09-27  
**Issue:** #279
**Amended:** 2026-12-28 (#808, B5)

## Context

FitVibe has a common background-job interface with an in-memory adapter and a BullMQ/Redis adapter. The in-memory adapter is useful for local development and isolated tests, but queued work and retry state disappear on process restart. Production previously allowed `REDIS_ENABLED=false`, which made that volatile adapter an implicit production option.

The shared job catalogue then included retention cleanup, leaderboard refresh, streak and seasonal-event evaluation, gamification projection reconciliation, audit-outbox flushing, and vibe-level decay.

## Decision

Production requires Redis/BullMQ.

- `REDIS_ENABLED=true` is mandatory in production.
- Production startup fails if the durable adapter is disabled or Redis cannot answer the queue health probe.
- The production Compose contract provides Redis with AOF persistence and a persistent `redis_data` volume.
- All shared job types use the durable adapter in production. No production-critical shared job may silently downgrade to process memory.
- The in-memory queue remains available only for development and test environments.
- Queue health is included in the application health response.
- CI runs a real Redis/BullMQ integration contract covering enqueue/worker processing and retry-to-failure behavior.

## Jobs that run

All `SHARED_JOB_TYPES` go through the durable production adapter, and no production job is intentionally lossy. A test compares this table with the code.

| Job                               | Started by                                                                                                                | Why it must survive a restart                 |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| `points.projection.reconcile`     | A saved, changed or deleted workout                                                                                       | Points and Vibe levels would stay out of date |
| `points.streaks.evaluate`         | A completed workout                                                                                                       | The streak bonus would be missing             |
| `points.seasonal_events.evaluate` | A completed workout                                                                                                       | The event bonus would be missing              |
| `auth.registration.dispatch`      | A registration                                                                                                            | The email would never be sent                 |
| `auth.password-reset.dispatch`    | A password reset request                                                                                                  | The email would never be sent                 |
| `fasting.reminder.dispatch`       | A started fast, delayed until its end                                                                                     | The reminder would never be sent              |
| `audit.outbox.flush`              | A schedule, every five minutes                                                                                            | Stored audit records would stay unwritten     |
| `retention.sweep`                 | **Nothing yet.** Its schedule belongs to account deletion (#96, ADR-050); until then an operator runs `pnpm db:retention` | Deleted accounts would stay in the database   |

### Recurring jobs

`startRecurringJobs` registers them when the server starts. In production, BullMQ keeps each schedule in Redis under the job's name, so a restart updates it instead of adding a second one. Development uses a timer in the process.

### Audit outbox

A new audit record already replays stored ones (ADR-016). On a quiet server that can take hours, so the schedule replays them too. Each run:

1. writes the records with the fewest failed attempts first, so that records that keep failing can't block the others;
2. writes a record without its actor if the account was deleted more than five minutes ago. `audit_log` clears the actor on deletion anyway, and such a record could otherwise never be written;
3. returns how many records are left.

The metric `audit_outbox_backlog` is counted for every scrape, not by the job: only one replica runs the job, but Prometheus reads them all. The alert `AuditRecordsNotWritten` fires when records are left for 15 minutes.

### Removed jobs

Nothing ever queued these two:

- **`leaderboard.refresh`:** leaderboards read `user_points` (ADR-062), so `mv_leaderboard` has no reader.
- **`vibe-level.decay`:** the decay is part of every gamification reconciliation. A run for all athletes would lower levels during a break, which ADR-041 rejects.

## Rate limiting

The current deployment is a single backend replica, so the existing process-local generic rate limiter remains acceptable at this stage. Before multiple backend replicas or broader public exposure are introduced, rate-limit state must move to shared infrastructure (Redis or equivalent). This scaling trigger is separate from background-job durability and must not block the current single-node deployment.

## Consequences

- Redis becomes a production startup dependency.
- A Redis outage makes the backend unhealthy/fail-closed instead of silently dropping to memory.
- Queued jobs and retry state survive backend restart/redeploy.
- Operations must back up/monitor the Redis volume and queue health in addition to PostgreSQL and ClamAV.
- Development remains simple because Redis is not mandatory outside production.
