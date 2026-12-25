import type { Knex } from "knex";
import { db } from "../../db/connection.js";
import type { JournalEntry, JournalValues } from "./journal.schemas.js";

export const JOURNAL_TABLE = "journal_entries";

/** `entry_date` as text: the driver would read a date as midnight in the server's zone. */
const entryColumns = () => [
  db.raw("to_char(entry_date, 'YYYY-MM-DD') AS date"),
  "mood",
  "stress",
  "sleep_quality as sleepQuality",
];

export async function listEntries(
  userId: string,
  from: string,
  to: string,
): Promise<JournalEntry[]> {
  return db(JOURNAL_TABLE)
    .where({ user_id: userId })
    .whereBetween("entry_date", [from, to])
    .orderBy("entry_date")
    .select<JournalEntry[]>(entryColumns());
}

/** Creates the day's entry or replaces its values; two saves at once leave one entry. */
export async function upsertEntry(
  userId: string,
  date: string,
  { mood, stress, sleepQuality }: JournalValues,
  trx: Knex.Transaction,
): Promise<JournalEntry> {
  const [entry] = await trx(JOURNAL_TABLE)
    .insert({ user_id: userId, entry_date: date, mood, stress, sleep_quality: sleepQuality })
    .onConflict(["user_id", "entry_date"])
    .merge({ mood, stress, sleep_quality: sleepQuality, updated_at: db.fn.now() })
    .returning<JournalEntry[]>(entryColumns());
  return entry;
}

export async function deleteEntry(userId: string, date: string): Promise<number> {
  return db(JOURNAL_TABLE).where({ user_id: userId, entry_date: date }).del();
}

export async function deleteAllEntries(userId: string, trx: Knex.Transaction): Promise<number> {
  return trx(JOURNAL_TABLE).where({ user_id: userId }).del();
}
