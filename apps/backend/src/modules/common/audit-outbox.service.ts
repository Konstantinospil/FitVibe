import { db } from "../../db/connection.js";
import { logger } from "../../config/logger.js";
import { isMissingActorError } from "./audit-errors.js";

/**
 * How long a record may wait for its actor. A missing actor can still belong to
 * a transaction that hasn't committed; after this time the account is gone.
 */
export const MISSING_ACTOR_GRACE_MS = 5 * 60 * 1000;

export interface AuditOutboxPayload {
  id: string;
  actor_user_id: string | null;
  entity_type: string;
  action: string;
  entity_id: string | null;
  outcome: string;
  request_id: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
}

export async function persistAuditOutbox(
  payload: AuditOutboxPayload,
  error: unknown,
): Promise<void> {
  const message = error instanceof Error ? error.message : String(error);
  await db("audit_outbox").insert({
    id: payload.id,
    payload,
    last_error: message,
    attempt_count: 0,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  });
}

/** `audit_log` clears the actor when an account is deleted; a late record gets the same. */
async function insertStoredRecord(payload: AuditOutboxPayload, storedAt: Date): Promise<void> {
  try {
    await db("audit_log").insert(payload).onConflict("id").ignore();
  } catch (error) {
    const accountIsGone =
      isMissingActorError(error) && Date.now() - storedAt.getTime() > MISSING_ACTOR_GRACE_MS;
    if (!accountIsGone) {
      throw error;
    }
    await db("audit_log")
      .insert({ ...payload, actor_user_id: null })
      .onConflict("id")
      .ignore();
  }
}

/** Writes stored records, those with the fewest failed attempts first so none blocks the rest. */
export async function flushAuditOutbox(limit = 100): Promise<number> {
  const rows = (await db("audit_outbox")
    .select(["id", "payload", "attempt_count", "created_at"])
    .orderBy([
      { column: "attempt_count", order: "asc" },
      { column: "created_at", order: "asc" },
    ])
    .limit(limit)) as Array<{
    id: string;
    payload: AuditOutboxPayload;
    attempt_count: number;
    created_at: Date | string;
  }>;

  let flushed = 0;
  for (const row of rows) {
    try {
      await insertStoredRecord(row.payload, new Date(row.created_at));
      await db("audit_outbox").where({ id: row.id }).del();
      flushed += 1;
    } catch (error) {
      await db("audit_outbox")
        .where({ id: row.id })
        .update({
          attempt_count: row.attempt_count + 1,
          last_error: error instanceof Error ? error.message : String(error),
          updated_at: new Date().toISOString(),
        });
      logger.error({ err: error, auditOutboxId: row.id }, "[AUDIT] outbox replay failed");
    }
  }
  return flushed;
}

/** Records that aren't in the audit log yet. */
export async function countAuditOutbox(): Promise<number> {
  const row = await db("audit_outbox").count({ count: "*" }).first<{ count: number | string }>();
  return Number(row?.count ?? 0);
}

/** The scheduled run: writes stored records and reports how many still can't be written. */
export async function replayAuditOutbox(): Promise<{ flushed: number; remaining: number }> {
  const flushed = await flushAuditOutbox();
  return { flushed, remaining: await countAuditOutbox() };
}
