import { logger } from "../../config/logger.js";
import type { SharedJobType } from "./job.handlers.js";
import { queueService } from "./queue.factory.js";

/** How often stored audit records are written again. The alert rules wait for three runs. */
export const AUDIT_OUTBOX_FLUSH_INTERVAL_MS = 5 * 60 * 1000;

/** Jobs that run on a schedule instead of being queued by a request (ADR-037). */
export const RECURRING_JOBS: ReadonlyArray<{ name: SharedJobType; everyMs: number }> = [
  { name: "audit.outbox.flush", everyMs: AUDIT_OUTBOX_FLUSH_INTERVAL_MS },
];

/** Registers every recurring job. Safe to repeat: a restart updates the schedule. */
export async function startRecurringJobs(): Promise<void> {
  for (const { name, everyMs } of RECURRING_JOBS) {
    await queueService.scheduleRecurring({ name, payload: {} }, everyMs);
    logger.info({ jobName: name, everyMs }, "[jobs] Recurring job scheduled");
  }
}
