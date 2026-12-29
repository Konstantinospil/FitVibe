import type { Knex } from "knex";
import { db } from "../../db/connection.js";
import {
  whereActiveAccount,
  whereAdultAccount,
  whereNoBlockBetween,
} from "../common/visibility.query.js";

export const SHARE_LINKS_TABLE = "session_share_links";

interface ShareLinkRow {
  id: string;
  session_id: string;
  owner_id: string;
  token: string;
  created_at: string;
  revoked_at: string | null;
}

export interface OwnShareLinkRow extends ShareLinkRow {
  title: string | null;
  completed_at: string | null;
}

export interface OpenedShareLinkRow {
  id: string;
  session_id: string;
  owner_id: string;
  title: string | null;
  completed_at: string | null;
  owner_username: string;
  owner_display_name: string;
}

interface LinkableSessionRow {
  id: string;
  owner_id: string;
  deleted_at: string | null;
  status: string;
  visibility: string;
}

/** The athlete's own session, locked so that links and visibility change together. */
export async function lockOwnSession(
  sessionId: string,
  ownerId: string,
  trx: Knex.Transaction,
): Promise<Pick<LinkableSessionRow, "id" | "status" | "visibility"> | undefined> {
  return trx<LinkableSessionRow>("sessions")
    .where({ id: sessionId, owner_id: ownerId })
    .whereNull("deleted_at")
    .forUpdate()
    .first("id", "status", "visibility");
}

export async function setSessionVisibility(
  sessionId: string,
  visibility: string,
  trx: Knex.Transaction,
): Promise<void> {
  await trx("sessions")
    .where({ id: sessionId })
    .update({ visibility, updated_at: new Date().toISOString() });
}

export async function findOpenLinkId(
  sessionId: string,
  trx: Knex.Transaction,
): Promise<string | undefined> {
  const row = await trx<ShareLinkRow>(SHARE_LINKS_TABLE)
    .where({ session_id: sessionId })
    .whereNull("revoked_at")
    .first("id");
  return row?.id;
}

export async function insertShareLink(
  row: Pick<ShareLinkRow, "session_id" | "owner_id" | "token">,
  trx: Knex.Transaction,
): Promise<string> {
  const [created] = await trx<ShareLinkRow>(SHARE_LINKS_TABLE).insert(row).returning("id");
  return created.id;
}

/** The session of the athlete's open link, if there is one with this id. */
export async function findOwnOpenLinkSession(
  id: string,
  ownerId: string,
): Promise<string | undefined> {
  const row = await db<ShareLinkRow>(SHARE_LINKS_TABLE)
    .where({ id, owner_id: ownerId })
    .whereNull("revoked_at")
    .first("session_id");
  return row?.session_id;
}

/** Ends a session's open link and returns its id. */
export async function revokeSessionLink(
  sessionId: string,
  trx?: Knex.Transaction,
): Promise<string | undefined> {
  const [revoked] = await (trx ?? db)<ShareLinkRow>(SHARE_LINKS_TABLE)
    .where({ session_id: sessionId })
    .whereNull("revoked_at")
    .update({ revoked_at: db.fn.now() as unknown as string })
    .returning("id");
  return revoked?.id;
}

function ownOpenLinks(ownerId: string): Knex.QueryBuilder {
  return db(`${SHARE_LINKS_TABLE} as l`)
    .join("sessions as s", "s.id", "l.session_id")
    .where("l.owner_id", ownerId)
    .whereNull("l.revoked_at")
    .whereNull("s.deleted_at");
}

export async function listOwnShareLinks(
  ownerId: string,
  limit: number,
  offset: number,
): Promise<{ rows: OwnShareLinkRow[]; total: number }> {
  const [rows, countRow] = await Promise.all([
    ownOpenLinks(ownerId)
      .select("l.*", "s.title", "s.completed_at")
      .orderBy("l.created_at", "desc")
      .orderBy("l.id")
      .limit(limit)
      .offset(offset) as Promise<OwnShareLinkRow[]>,
    ownOpenLinks(ownerId).count<{ count: string }[]>({ count: "l.id" }).first(),
  ]);
  return { rows, total: Number(countRow?.count ?? 0) };
}

export async function findOwnShareLink(
  id: string,
  ownerId: string,
): Promise<OwnShareLinkRow | undefined> {
  return (await ownOpenLinks(ownerId)
    .where("l.id", id)
    .select("l.*", "s.title", "s.completed_at")
    .first()) as OwnShareLinkRow | undefined;
}

/**
 * The workout behind a link, if this viewer may open it now: the link is open,
 * the workout is completed and not private, its owner is an active adult
 * account (FR-017), and no block stands between the two (ADR-010).
 */
export async function findSharedWorkout(
  token: string,
  viewerId: string,
): Promise<OpenedShareLinkRow | undefined> {
  const query = db(`${SHARE_LINKS_TABLE} as l`)
    .join("sessions as s", "s.id", "l.session_id")
    .join("users as u", "u.id", "l.owner_id")
    .join("profiles as p", "p.user_id", "l.owner_id")
    .where("l.token", token)
    .whereNull("l.revoked_at")
    .whereNull("s.deleted_at")
    .where("s.status", "completed")
    .whereNot("s.visibility", "private");
  whereActiveAccount(query, "u");
  whereAdultAccount(query, "p");
  whereNoBlockBetween(query, viewerId, "l.owner_id");
  return (await query
    .select(
      "l.id",
      "l.session_id",
      "l.owner_id",
      "s.title",
      "s.completed_at",
      "p.alias as owner_username",
      "u.display_name as owner_display_name",
    )
    .first()) as OpenedShareLinkRow | undefined;
}
