import type { Knex } from "knex";
import { insertAudit } from "../common/audit.util.js";
import { revokeSessionLink } from "../share-links/share-links.repository.js";
import { isAdultAccount } from "../users/users.age-policy.js";
import {
  insertSessionFeedItemAtomic,
  retireSessionFeedItem,
} from "./feed.publication.repository.js";

export async function ensureSessionPublished(
  ownerId: string,
  sessionId: string,
  visibility: "public" | "followers" = "public",
): Promise<{ feedItemId: string; created: boolean }> {
  const result = await insertSessionFeedItemAtomic({
    ownerId,
    sessionId,
    visibility,
  });

  if (result.created) {
    await auditPublication(ownerId, sessionId, result.row.id);
  }

  return { feedItemId: result.row.id, created: result.created };
}

export async function auditPublication(
  ownerId: string,
  sessionId: string,
  feedItemId: string,
): Promise<void> {
  await insertAudit({
    actorUserId: ownerId,
    entityType: "feed_items",
    action: "feed.publish",
    entityId: feedItemId,
    metadata: { session_id: sessionId },
  });
}

/**
 * Brings the feed and the share link in line with a workout's status and visibility,
 * in the transaction that changes them (ADR-007). Returns the feed item's ID if the
 * workout is newly published; the caller audits that with `auditPublication` after the
 * commit, so that nothing undone is ever audited.
 */
export async function reconcileSessionPublication(
  ownerId: string,
  sessionId: string,
  status: string,
  visibility: string,
  trx: Knex.Transaction,
): Promise<string | null> {
  // ADR-071: private means nobody else sees it, so the workout's link ends too.
  // A reopened workout keeps its link, which works again once it is finished.
  if (visibility === "private" || status === "canceled") {
    await revokeSessionLink(sessionId, trx);
  }
  if (status === "completed" && (visibility === "public" || visibility === "followers")) {
    // FR-017: a restricted account's session that was shared before the gate
    // isn't published again; one already on the feed is kept and hidden at
    // read time (ADR-054 §8).
    if (!(await isAdultAccount(ownerId, new Date(), trx))) {
      return null;
    }
    const { row, created } = await insertSessionFeedItemAtomic(
      { ownerId, sessionId, visibility },
      trx,
    );
    return created ? row.id : null;
  }
  await retireSessionFeedItem(sessionId, trx);
  return null;
}
