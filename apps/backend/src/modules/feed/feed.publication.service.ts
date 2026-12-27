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
    await insertAudit({
      actorUserId: ownerId,
      entityType: "feed_items",
      action: "feed.publish",
      entityId: result.row.id,
      metadata: { session_id: sessionId },
    });
  }

  return { feedItemId: result.row.id, created: result.created };
}

export async function reconcileSessionPublication(
  ownerId: string,
  sessionId: string,
  status: string,
  visibility: string,
): Promise<void> {
  // ADR-071: private means nobody else sees it, so the workout's link ends too.
  // A reopened workout keeps its link, which works again once it is finished.
  if (visibility === "private" || status === "canceled") {
    await revokeSessionLink(sessionId);
  }
  if (status === "completed" && (visibility === "public" || visibility === "followers")) {
    // FR-017: a restricted account's session that was shared before the gate
    // isn't published again; one already on the feed is kept and hidden at
    // read time (ADR-054 §8).
    if (await isAdultAccount(ownerId)) {
      await ensureSessionPublished(ownerId, sessionId, visibility);
    }
    return;
  }
  await retireSessionFeedItem(sessionId);
}
