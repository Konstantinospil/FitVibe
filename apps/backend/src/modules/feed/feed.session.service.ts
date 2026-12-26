import { HttpError } from "../../utils/http.js";
import { cloneOne } from "../sessions/sessions.clone.service.js";
import type { SessionWithExercises } from "../sessions/sessions.types.js";
import { ensureSessionInteractionAllowed, loadSessionOrThrow } from "./feed.access.js";
import { CloneFromFeedSchema } from "./feed.schemas.js";
import { ensureSessionPublished } from "./feed.publication.service.js";
import { assertAdultAccount } from "../users/users.age-policy.js";

/**
 * Copies a workout from the feed into the athlete's own plan (US-3.6).
 *
 * The source may belong to someone else, so it is read only after the same
 * visibility check as every other feed interaction. The copy is planned,
 * private and outside any plan; it keeps only the planned exercises, not the
 * owner's notes, and credits its source. Only the start time can be chosen.
 */
export async function cloneSessionFromFeed(
  userId: string,
  sourceSessionId: string,
  payload: unknown = {},
): Promise<SessionWithExercises> {
  const parsed = CloneFromFeedSchema.safeParse(payload ?? {});
  if (!parsed.success) {
    throw new HttpError(400, "E.FEED.CLONE_INVALID", "FEED_CLONE_INVALID");
  }

  const session = await loadSessionOrThrow(sourceSessionId);
  await ensureSessionInteractionAllowed(userId, session);

  return cloneOne(
    userId,
    sourceSessionId,
    {
      planned_at: parsed.data.planned_at ?? new Date().toISOString(),
      plan_id: null,
      visibility: "private",
      recurrence_rule: null,
      include_actual: false,
      // Another athlete's notes stay theirs, as when a public workout is planned (ADR-052).
      ...(session.owner_id === userId ? {} : { notes: null }),
    },
    { sharedSourceOwnerId: session.owner_id },
  );
}

export async function publishSession(
  userId: string,
  sessionId: string,
): Promise<{ feedItemId: string }> {
  const session = await loadSessionOrThrow(sessionId);

  if (session.owner_id !== userId) {
    throw new HttpError(403, "E.FEED.NOT_OWNER", "FEED_NOT_OWNER");
  }

  // FR-017: publishing and share links are for adults only.
  await assertAdultAccount(userId);

  if (session.status !== "completed") {
    throw new HttpError(400, "E.FEED.SESSION_NOT_COMPLETED", "FEED_SESSION_NOT_COMPLETED");
  }

  if (session.visibility !== "public" && session.visibility !== "followers") {
    throw new HttpError(400, "E.FEED.SESSION_NOT_PUBLIC", "FEED_SESSION_NOT_PUBLIC");
  }

  const published = await ensureSessionPublished(
    userId,
    sessionId,
    session.visibility as "public" | "followers",
  );
  return { feedItemId: published.feedItemId };
}
