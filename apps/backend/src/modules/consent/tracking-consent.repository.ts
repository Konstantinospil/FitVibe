import type { Knex } from "knex";
import { db } from "../../db/connection.js";

export const USER_CONSENTS_TABLE = "user_consents";

/** What one consent covers; the only purpose so far (ADR-068). */
const DAILY_TRACKING = "daily_tracking";

interface UserConsentRow {
  id: string;
  user_id: string;
  purpose: string;
  text_version: string;
  given_at: Date;
  withdrawn_at: Date | null;
}

/**
 * The time of this statement. `now()` is when the transaction began, which can be
 * before a consent that it waited for, so a withdrawal would seem to come first.
 */
const clockNow = (trx: Knex.Transaction) => trx.raw<Date>("clock_timestamp()");

const openConsents = (userId: string, trx?: Knex.Transaction) =>
  (trx ?? db)<UserConsentRow>(USER_CONSENTS_TABLE)
    .where({ user_id: userId, purpose: DAILY_TRACKING })
    .whereNull("withdrawn_at");

/** When the athlete agreed to this version of the text; undefined if they haven't, or withdrew. */
export async function findOpenConsent(
  userId: string,
  textVersion: string,
  trx?: Knex.Transaction,
): Promise<Date | undefined> {
  const row = await openConsents(userId, trx)
    .where({ text_version: textVersion })
    .first<Pick<UserConsentRow, "given_at"> | undefined>("given_at");
  return row?.given_at;
}

export async function insertConsent(
  userId: string,
  textVersion: string,
  trx: Knex.Transaction,
): Promise<Date> {
  const [row] = await trx<UserConsentRow>(USER_CONSENTS_TABLE)
    .insert({
      user_id: userId,
      purpose: DAILY_TRACKING,
      text_version: textVersion,
      given_at: clockNow(trx),
    })
    .returning("given_at");
  return row.given_at;
}

/** Closes every open consent, also to earlier versions; returns those versions. */
export async function closeConsents(userId: string, trx: Knex.Transaction): Promise<string[]> {
  const rows = await openConsents(userId, trx)
    .update({ withdrawn_at: clockNow(trx) })
    .returning("text_version");
  return rows.map((row) => row.text_version);
}
