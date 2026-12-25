import type { Knex } from "knex";
import { db } from "../../db/connection.js";

export const FASTS_TABLE = "fasts";

export interface FastRow {
  id: string;
  user_id: string;
  started_at: Date;
  ended_at: Date | null;
  reminder_sent_at: Date | null;
}

const COLUMNS = ["id", "user_id", "started_at", "ended_at", "reminder_sent_at"] as const;

const fasts = (trx?: Knex.Transaction) => (trx ?? db)<FastRow>(FASTS_TABLE);

/** Serializes one athlete's changes, so overlap checks see each other's result. */
export async function withAthleteLocked<T>(
  userId: string,
  work: (trx: Knex.Transaction) => Promise<T>,
): Promise<T> {
  return db.transaction(async (trx) => {
    await trx("users").where({ id: userId }).forUpdate().first("id");
    return work(trx);
  });
}

export async function findFast(
  userId: string,
  id: string,
  trx?: Knex.Transaction,
): Promise<FastRow | undefined> {
  return fasts(trx)
    .where({ id, user_id: userId })
    .first(...COLUMNS);
}

export async function findRunningFast(
  userId: string,
  trx?: Knex.Transaction,
): Promise<FastRow | undefined> {
  return fasts(trx)
    .where({ user_id: userId })
    .whereNull("ended_at")
    .first(...COLUMNS);
}

/** Whether another fast shares time with this one; touching ends don't count. */
export async function overlapsAnotherFast(
  userId: string,
  fast: { id?: string; startedAt: Date; endedAt: Date | null },
  trx: Knex.Transaction,
): Promise<boolean> {
  const query = fasts(trx)
    .where({ user_id: userId })
    .whereRaw(
      `tstzrange(started_at, COALESCE(ended_at, 'infinity')) &&
       tstzrange(?::timestamptz, COALESCE(?::timestamptz, 'infinity'))`,
      [fast.startedAt.toISOString(), fast.endedAt?.toISOString() ?? null],
    );
  if (fast.id) {
    query.whereNot({ id: fast.id });
  }
  return Boolean(await query.first("id"));
}

export async function insertFast(
  userId: string,
  startedAt: Date,
  trx: Knex.Transaction,
): Promise<FastRow> {
  const [row] = await fasts(trx)
    .insert({ user_id: userId, started_at: startedAt })
    .returning([...COLUMNS]);
  return row;
}

export async function updateFastTimes(
  id: string,
  times: { startedAt: Date; endedAt: Date | null },
  trx: Knex.Transaction,
): Promise<FastRow> {
  const [row] = await trx(FASTS_TABLE)
    .where({ id })
    .update({ started_at: times.startedAt, ended_at: times.endedAt, updated_at: trx.fn.now() })
    .returning<FastRow[]>([...COLUMNS]);
  return row;
}

export async function deleteFast(userId: string, id: string): Promise<number> {
  return fasts().where({ id, user_id: userId }).del();
}

export async function deleteAllFasts(userId: string, trx: Knex.Transaction): Promise<number> {
  return fasts(trx).where({ user_id: userId }).del();
}

export async function listFinishedFasts(
  userId: string,
  page: { limit: number; offset: number },
): Promise<{ rows: FastRow[]; total: number }> {
  const finished = () => fasts().where({ user_id: userId }).whereNotNull("ended_at");
  const [rows, count] = await Promise.all([
    finished()
      .orderBy("started_at", "desc")
      .limit(page.limit)
      .offset(page.offset)
      .select(...COLUMNS),
    finished().count<{ count: string }[]>("* as count"),
  ]);
  return { rows, total: Number(count[0].count) };
}

export async function listFastsInRange(
  userId: string,
  from: string,
  to: string,
): Promise<FastRow[]> {
  return fasts()
    .where({ user_id: userId })
    .where("started_at", "<=", to)
    .where((query) => void query.whereNull("ended_at").orWhere("ended_at", ">", from))
    .orderBy("started_at")
    .select(...COLUMNS);
}

/**
 * Marks a fast as reminded and returns it, or nothing when no reminder is due:
 * already sent, ended, deleted, or started later than `startedBefore`.
 */
export async function claimReminder(
  id: string,
  startedBefore: Date,
  now: Date,
): Promise<FastRow | undefined> {
  const [row] = await db(FASTS_TABLE)
    .where({ id })
    .whereNull("ended_at")
    .whereNull("reminder_sent_at")
    .where("started_at", "<=", startedBefore)
    .update({ reminder_sent_at: now })
    .returning<FastRow[]>([...COLUMNS]);
  return row;
}

/** Undoes a claim whose email could not be sent, so the retry can send it. */
export async function releaseReminder(id: string): Promise<void> {
  await db(FASTS_TABLE).where({ id }).update({ reminder_sent_at: null });
}
