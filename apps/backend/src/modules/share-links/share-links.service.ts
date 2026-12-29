import crypto from "node:crypto";
import { AUTH_SECURITY_POLICY } from "../../config/security-policy.js";
import { db } from "../../db/connection.js";
import { HttpError } from "../../utils/http.js";
import { insertAudit } from "../common/audit.util.js";
import { assertAdultAccount } from "../users/users.age-policy.js";
import { readPlannedStructure } from "../workouts/workouts.service.js";
import {
  findOpenLinkId,
  findOwnOpenLinkSession,
  findOwnShareLink,
  findSharedWorkout,
  insertShareLink,
  listOwnShareLinks,
  lockOwnSession,
  revokeSessionLink,
  setSessionVisibility,
  type OwnShareLinkRow,
} from "./share-links.repository.js";
import type { SharedWorkout, ShareLink, ShareLinkList } from "./share-links.types.js";

const AUDIT_ENTITY = "session_share_links";

/** One answer for a wrong, revoked or refused link, so it never says which. */
function linkNotFound(): HttpError {
  return new HttpError(404, "E.SHARE_LINK.NOT_FOUND", "SHARE_LINK_NOT_FOUND");
}

function toShareLink(row: OwnShareLinkRow): ShareLink {
  return {
    id: row.id,
    token: row.token,
    createdAt: row.created_at,
    session: { id: row.session_id, title: row.title, completedAt: row.completed_at },
  };
}

/**
 * Creates the link of a completed workout, or returns the open one it already
 * has (ADR-071). A private workout becomes a `link` workout; a wider visibility
 * stays as it is. Sharing is for adults only (US-24.2-AC02).
 */
export async function createShareLink(
  userId: string,
  sessionId: string,
): Promise<{ link: ShareLink; created: boolean }> {
  const { id, created } = await db.transaction(async (trx) => {
    const session = await lockOwnSession(sessionId, userId, trx);
    if (!session) {
      throw new HttpError(404, "E.SESSION.NOT_FOUND", "SESSION_NOT_FOUND");
    }
    await assertAdultAccount(userId);
    if (session.status !== "completed") {
      throw new HttpError(
        422,
        "E.SHARE_LINK.SESSION_NOT_COMPLETED",
        "SHARE_LINK_SESSION_NOT_COMPLETED",
      );
    }
    if (session.visibility === "private") {
      await setSessionVisibility(sessionId, "link", trx);
    }
    const existing = await findOpenLinkId(sessionId, trx);
    if (existing) {
      return { id: existing, created: false };
    }
    const token = crypto
      .randomBytes(AUTH_SECURITY_POLICY.linkToken.randomBytes)
      .toString("base64url");
    const inserted = await insertShareLink({ session_id: sessionId, owner_id: userId, token }, trx);
    return { id: inserted, created: true };
  });

  if (created) {
    await insertAudit({
      actorUserId: userId,
      entityType: AUDIT_ENTITY,
      action: "share_link.create",
      entityId: id,
      metadata: { session_id: sessionId },
    });
  }

  const link = await findOwnShareLink(id, userId);
  if (!link) {
    throw linkNotFound();
  }
  return { link: toShareLink(link), created };
}

/** The athlete's open links, newest first. */
export async function listShareLinks(
  userId: string,
  limit: number,
  offset: number,
): Promise<ShareLinkList> {
  const { rows, total } = await listOwnShareLinks(userId, limit, offset);
  return { data: rows.map(toShareLink), total, limit, offset };
}

/** Ends a link for good. A workout that was only shared by link is private again. */
export async function revokeShareLink(userId: string, id: string): Promise<void> {
  const sessionId = await findOwnOpenLinkSession(id, userId);
  if (!sessionId) {
    throw linkNotFound();
  }
  await db.transaction(async (trx) => {
    const session = await lockOwnSession(sessionId, userId, trx);
    if ((await revokeSessionLink(sessionId, trx)) !== id) {
      throw linkNotFound();
    }
    if (session?.visibility === "link") {
      await setSessionVisibility(sessionId, "private", trx);
    }
  });
  await insertAudit({
    actorUserId: userId,
    entityType: AUDIT_ENTITY,
    action: "share_link.revoke",
    entityId: id,
    metadata: { session_id: sessionId },
  });
}

/** Opens a link as a signed-in athlete; everything that forbids it answers 404. */
export async function openShareLink(viewerId: string, token: string): Promise<SharedWorkout> {
  const row = await findSharedWorkout(token, viewerId);
  if (!row) {
    throw linkNotFound();
  }
  const structure = await readPlannedStructure(row.session_id, row.owner_id);
  if (!structure) {
    throw linkNotFound();
  }
  const isOwner = row.owner_id === viewerId;
  if (!isOwner) {
    // ADR-010: use of a link is audited.
    await insertAudit({
      actorUserId: viewerId,
      entityType: AUDIT_ENTITY,
      action: "share_link.open",
      entityId: row.id,
    });
  }
  return {
    title: row.title,
    completedAt: row.completed_at,
    owner: { username: row.owner_username, displayName: row.owner_display_name },
    isOwner,
    ...structure,
  };
}
