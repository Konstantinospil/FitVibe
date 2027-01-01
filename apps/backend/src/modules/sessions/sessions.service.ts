import { v4 as uuidv4 } from "uuid";
import type { Knex } from "knex";
import { db } from "../../db/connection.js";
import {
  findOverlappingSessions,
  listSessions,
  getSessionById,
  findSourceCreator,
  getSessionWithDetails,
  createSession,
  updateSession,
  cancelSession,
  replaceSessionExercises,
  refreshSessionSummary,
} from "./sessions.repository.js";
import type {
  CreateSessionDTO,
  UpdateSessionDTO,
  Session,
  SessionListItem,
  SessionQuery,
  PaginatedResult,
  SessionVibeChanges,
  SessionWithExercises,
} from "./sessions.types";
import { recomputeProgress } from "../plans/plans.service.js";
import { insertAudit } from "../common/audit.util.js";
import { HttpError } from "../../utils/http.js";
import { auditPublication, reconcileSessionPublication } from "../feed/feed.publication.service.js";
import {
  markGamificationStale,
  scheduleGamificationReconciliation,
} from "../points/gamification-projection.service.js";
import { ensureSessionInteractionAllowed, loadSessionOrThrow } from "../feed/feed.access.js";
import {
  ensureNonNegativeInteger,
  ensurePlanExists,
  trimToNull,
} from "./sessions.normalization.js";
import {
  DEFAULT_SESSION_DURATION_MIN,
  performedTimes,
  type ScheduleWindow,
} from "./sessions.schedule.js";
import { closedPause } from "./sessions.execution.service.js";
import { assertVisibilityAllowed } from "../users/users.age-policy.js";
import { archiveWorkoutsForSession } from "../workouts/workouts.repository.js";
import {
  listActiveSessionVibeChanges,
  listActiveVibeLedger,
} from "../points/vibe-level.repository.js";
import { sessionLevelChange } from "../points/vibe-state.service.js";
import { insertLoggedIntake } from "./sessions.intake.service.js";
import { normalizeSessionStructure } from "./sessions.blocks.js";

/**
 * Server-side re-validation for rescheduling and resizing (US-4.3-AC03). Clients
 * detect the same overlap before saving; the server stays authoritative.
 */
async function ensureScheduleSlotFree(
  userId: string,
  sessionId: string,
  window: ScheduleWindow,
  trx: Knex.Transaction,
): Promise<void> {
  const conflicts = await findOverlappingSessions(
    userId,
    [window],
    { excludeSessionId: sessionId },
    trx,
  );
  if (conflicts.length > 0) {
    throw new HttpError(
      422,
      "E.SESSION.SCHEDULE_CONFLICT",
      "Another session is planned during this time",
      { conflictingSessionIds: conflicts.map((conflict) => conflict.id) },
    );
  }
}

const allowedTransitions: Record<string, string[]> = {
  planned: ["in_progress", "completed", "canceled"],
  in_progress: ["completed", "canceled"],
  completed: [],
  canceled: [],
};

export async function getAll(
  userId: string,
  query: SessionQuery,
): Promise<PaginatedResult<SessionListItem>> {
  return listSessions(userId, query);
}

export async function getOne(userId: string, id: string): Promise<SessionWithExercises> {
  const accessSession = await loadSessionOrThrow(id);
  await ensureSessionInteractionAllowed(userId, accessSession);

  const session = await getSessionWithDetails(id, accessSession.owner_id);
  if (!session) {
    throw new HttpError(404, "E.SESSION.NOT_FOUND", "SESSION_NOT_FOUND");
  }
  // The photo (ADR-044), intake (ADR-045) and calories (ADR-086) are personal: a public session is
  // shown to anyone else without them. So is whether it is saved as a workout (ADR-052).
  return session.owner_id === userId
    ? { ...session, source_creator: await findSourceCreator(session.source_session_id, userId) }
    : {
        ...session,
        photo: null,
        intake: null,
        calories: null,
        saved_workout: null,
        source_creator: null,
      };
}

/**
 * The Vibe level changes a session caused (issue 289). They are personal, so only
 * the owner sees them; anyone else gets the same 404 as for a missing session.
 * The list is empty until the session is completed and its points are processed.
 */
export async function getSessionVibeChanges(
  userId: string,
  id: string,
): Promise<SessionVibeChanges> {
  // Scoped to the owner and to sessions not deleted, so a missing session and
  // someone else's answer the same way.
  if (!(await getSessionById(id, userId))) {
    throw new HttpError(404, "E.SESSION.NOT_FOUND", "SESSION_NOT_FOUND");
  }
  const changes = await listActiveSessionVibeChanges(userId, id);
  // Levels are the ones the Dashboard and Insights show (ADR-061), as they stood
  // when this session was completed.
  const ledger = changes.length > 0 ? await listActiveVibeLedger(userId, new Date()) : [];
  return {
    session_id: id,
    changes: changes.map((change) => {
      const { previousLevel, newLevel } = sessionLevelChange(ledger, change.domain_code, id);
      return {
        domain_code: change.domain_code,
        previous_level: previousLevel,
        new_level: newLevel,
        change: newLevel - previousLevel,
        points: change.points_awarded ?? 0,
      };
    }),
  };
}

function resultNoteWithoutResult(): HttpError {
  return new HttpError(
    400,
    "E.SESSION.RESULT_NOTE_WITHOUT_RESULT",
    "result_note is only accepted for a completed session",
  );
}

/** Calories depend on the athlete and on what was done, so a plan has none (ADR-086). */
function caloriesWithoutResult(): HttpError {
  return new HttpError(
    400,
    "E.SESSION.CALORIES_WITHOUT_RESULT",
    "calories are only accepted for a completed session",
  );
}

export async function createOne(
  userId: string,
  dto: CreateSessionDTO,
  /** The global workout it is planned from, recorded as `template_id` (ADR-086). */
  { templateId = null }: { templateId?: string | null } = {},
): Promise<SessionWithExercises> {
  // FR-017: sharing beyond private is for adults only; refuse before any write.
  await assertVisibilityAllowed(userId, dto.visibility);
  const structure = normalizeSessionStructure(dto.exercises, dto.blocks);
  const sessionId = uuidv4();
  const now = new Date();
  const timestamp = now.toISOString();
  const logging = dto.status === "completed";
  if (dto.completion_outcome !== undefined && !logging) {
    throw new HttpError(
      400,
      "E.SESSION.OUTCOME_WITHOUT_COMPLETION",
      "completion_outcome is only accepted for a completed session",
    );
  }
  if (dto.result_note !== undefined && !logging) {
    throw resultNoteWithoutResult();
  }
  if (dto.calories !== undefined && !logging) {
    throw caloriesWithoutResult();
  }
  if (dto.intake?.length && !logging) {
    throw new HttpError(
      400,
      "E.SESSION.INTAKE_WITHOUT_RESULT",
      "intake is only accepted with a logged (completed) session",
    );
  }
  const plannedAt = new Date(dto.planned_at).toISOString();
  const plannedDurationMin = dto.planned_duration_min ?? DEFAULT_SESSION_DURATION_MIN;

  const row: Session = {
    id: sessionId,
    owner_id: userId,
    plan_id: dto.plan_id ?? null,
    template_id: templateId,
    title: trimToNull(dto.title),
    planned_at: plannedAt,
    planned_duration_min: plannedDurationMin,
    status: logging ? "completed" : "planned",
    visibility: dto.visibility ?? "private",
    notes: trimToNull(dto.notes),
    result_note: logging ? trimToNull(dto.result_note) : null,
    calories: dto.calories ?? null,
    recurrence_rule: trimToNull(dto.recurrence_rule),
    ...(logging
      ? {
          ...performedTimes(plannedAt, plannedDurationMin, now),
          completion_outcome: dto.completion_outcome ?? "completed",
        }
      : {}),
    created_at: timestamp,
    updated_at: timestamp,
  };

  // Everything that can fail is in the transaction: an error after it would invite a
  // second try, and with it a second workout (ADR-007).
  const { created, publishedAs } = await db.transaction(async (trx) => {
    if (row.plan_id) {
      await ensurePlanExists(trx, row.plan_id, userId);
    }

    await createSession(row, trx);
    if (structure.exercises.length > 0) {
      await replaceSessionExercises(trx, sessionId, structure);
    }
    if (logging && row.completed_at) {
      await insertLoggedIntake(trx, sessionId, row.completed_at, dto.intake ?? []);
    }
    if (logging) {
      await markGamificationStale(userId, false, trx);
    }
    if (row.plan_id) {
      await recomputeProgress(userId, row.plan_id, trx);
    }
    const feedItemId = logging
      ? await reconcileSessionPublication(userId, sessionId, row.status, row.visibility, trx)
      : null;

    const session = await getSessionWithDetails(sessionId, userId, {}, trx);
    if (!session) {
      throw new HttpError(500, "E.SESSION.CREATE_FAILED", "SESSION_CREATE_FAILED", {
        sessionId,
        userId,
      });
    }
    return { created: session, publishedAs: feedItemId };
  });

  await insertAudit({
    actorUserId: userId,
    entityType: "sessions",
    action: "create",
    entityId: sessionId,
    metadata: {
      title: row.title,
      plan_id: row.plan_id,
      planned_at: row.planned_at,
      visibility: row.visibility,
      recurrence_rule: row.recurrence_rule,
      exercise_count: structure.exercises.length,
      block_count: structure.blocks.length,
      status: row.status,
      completion_outcome: row.completion_outcome ?? null,
    },
  });

  if (publishedAs) {
    await auditPublication(userId, sessionId, publishedAs);
  }

  if (structure.exercises.length > 0 || created.status === "completed") {
    await refreshSessionSummary();
  }

  if (logging) {
    scheduleGamificationReconciliation(userId, sessionId, false);
  }

  return created;
}

export async function updateOne(
  userId: string,
  id: string,
  dto: UpdateSessionDTO,
): Promise<SessionWithExercises> {
  const current = await getSessionById(id, userId);
  if (!current) {
    throw new HttpError(404, "E.SESSION.NOT_FOUND", "SESSION_NOT_FOUND");
  }
  // FR-017: sharing beyond private is for adults only; "Stop sharing" stays open.
  await assertVisibilityAllowed(userId, dto.visibility);

  const correctionFieldsTouched =
    dto.plan_id !== undefined ||
    dto.planned_at !== undefined ||
    dto.planned_duration_min !== undefined ||
    dto.started_at !== undefined ||
    dto.completed_at !== undefined ||
    dto.exercises !== undefined;

  if (current.status === "completed" && correctionFieldsTouched) {
    throw new HttpError(
      409,
      "E.SESSION.REOPEN_REQUIRED",
      "Completed workout records must be reopened before correction.",
    );
  }

  // ADR-046: blocks are only meaningful with the exercises they group, and
  // replacing the exercises replaces the blocks.
  if (dto.blocks !== undefined && dto.exercises === undefined) {
    throw new HttpError(
      400,
      "E.SESSION.BLOCKS_WITHOUT_EXERCISES",
      "blocks are only accepted together with exercises",
    );
  }
  const structure = dto.exercises ? normalizeSessionStructure(dto.exercises, dto.blocks) : null;

  const targetStatus = dto.status;
  if (
    dto.completion_outcome !== undefined &&
    !(targetStatus === "completed" && current.status !== "completed")
  ) {
    throw new HttpError(
      400,
      "E.SESSION.OUTCOME_WITHOUT_COMPLETION",
      "completion_outcome is only accepted when the session is completed",
    );
  }
  // The note describes a result, so the session must be, or become, completed.
  if (dto.result_note !== undefined && (targetStatus ?? current.status) !== "completed") {
    throw resultNoteWithoutResult();
  }
  if (dto.calories !== undefined && (targetStatus ?? current.status) !== "completed") {
    throw caloriesWithoutResult();
  }
  let targetStartedAt = dto.started_at;
  let targetCompletedAt = dto.completed_at;
  let targetDeletedAt: string | null | undefined;
  const updates: Partial<Session> = {
    updated_at: new Date().toISOString(),
  };

  if (targetStatus && targetStatus !== current.status) {
    const allowed = allowedTransitions[current.status] ?? [];
    if (!allowed.includes(targetStatus)) {
      throw new HttpError(
        400,
        "E.SESSION.INVALID_STATUS",
        `Invalid status transition: ${current.status} -> ${targetStatus}`,
      );
    }

    const nowIso = new Date().toISOString();
    if (targetStatus === "in_progress" && !targetStartedAt) {
      targetStartedAt = nowIso;
    }
    if (targetStatus === "in_progress") {
      // The first set's timer starts with the workout (ADR-043).
      updates.set_started_at = targetStartedAt;
    }
    if (targetStatus === "completed" && !targetCompletedAt) {
      targetCompletedAt = nowIso;
    }
    if (targetStatus === "completed") {
      updates.completion_outcome = dto.completion_outcome ?? "completed";
      // Finishing while paused ends the pause (ADR-043).
      if (current.paused_at) {
        Object.assign(updates, closedPause(current, new Date()));
      }
    }
    if (targetStatus === "canceled") {
      targetDeletedAt = nowIso;
    }
  }

  if (dto.plan_id !== undefined) {
    updates.plan_id = dto.plan_id ?? null;
  }
  if (dto.title !== undefined) {
    updates.title = trimToNull(dto.title);
  }
  if (dto.planned_at) {
    updates.planned_at = new Date(dto.planned_at).toISOString();
  }
  if (dto.planned_duration_min !== undefined) {
    updates.planned_duration_min = dto.planned_duration_min;
  }
  if (targetStatus) {
    updates.status = targetStatus;
  }
  if (dto.visibility) {
    updates.visibility = dto.visibility;
  }
  if (dto.notes !== undefined) {
    updates.notes = trimToNull(dto.notes);
  }
  if (dto.result_note !== undefined) {
    updates.result_note = trimToNull(dto.result_note);
  }
  if (dto.recurrence_rule !== undefined) {
    updates.recurrence_rule = trimToNull(dto.recurrence_rule);
  }
  if (targetStartedAt !== undefined) {
    updates.started_at = targetStartedAt ? new Date(targetStartedAt).toISOString() : null;
  }
  if (targetCompletedAt !== undefined) {
    updates.completed_at = targetCompletedAt ? new Date(targetCompletedAt).toISOString() : null;
  }
  if (dto.calories !== undefined) {
    updates.calories = ensureNonNegativeInteger("calories", dto.calories, "session") ?? null;
  }
  if (targetDeletedAt !== undefined) {
    updates.deleted_at = targetDeletedAt;
  }

  const completing = targetStatus === "completed" && current.status !== "completed";
  const fullGamificationRebuild = completing && current.gamification_rebuild_required === true;
  const movesStart =
    updates.planned_at !== undefined &&
    new Date(updates.planned_at).getTime() !== new Date(current.planned_at).getTime();
  const changesLength =
    updates.planned_duration_min !== undefined &&
    updates.planned_duration_min !== current.planned_duration_min;
  const occupiedStatus = targetStatus ?? current.status;
  const reschedulesTo: ScheduleWindow | undefined =
    (movesStart || changesLength) && occupiedStatus !== "canceled"
      ? {
          start: updates.planned_at ?? current.planned_at,
          durationMin: updates.planned_duration_min ?? current.planned_duration_min,
        }
      : undefined;

  const { updated, publishedAs } = await db.transaction(async (trx) => {
    if (dto.plan_id) {
      await ensurePlanExists(trx, dto.plan_id, userId);
    }

    if (reschedulesTo !== undefined) {
      await ensureScheduleSlotFree(userId, id, reschedulesTo, trx);
    }

    const affected = await updateSession(id, userId, updates, trx);
    if (affected === 0) {
      throw new HttpError(404, "E.SESSION.NOT_FOUND", "SESSION_NOT_FOUND");
    }

    if (structure !== null) {
      await replaceSessionExercises(trx, id, structure);
    }

    // Canceling deletes the session, and with it the workout saved from it (ADR-052).
    if (targetDeletedAt) {
      await archiveWorkoutsForSession(id, trx);
    }

    if (completing) {
      await markGamificationStale(userId, fullGamificationRebuild, trx);
    }

    const includeDeleted = targetStatus === "canceled";
    const session = await getSessionWithDetails(id, userId, { includeDeleted }, trx);
    if (!session) {
      throw new HttpError(500, "E.SESSION.UPDATE_FAILED", "SESSION_UPDATE_FAILED");
    }
    // Always in the same order, so that two requests can't block each other.
    const planIds = new Set(
      [current.plan_id, session.plan_id].filter((planId) => typeof planId === "string"),
    );
    for (const planId of [...planIds].sort()) {
      await recomputeProgress(userId, planId, trx);
    }

    const publicationChanged =
      current.status !== session.status ||
      (dto.visibility !== undefined && current.visibility !== session.visibility);
    const feedItemId = publicationChanged
      ? await reconcileSessionPublication(userId, id, session.status, session.visibility, trx)
      : null;
    return { updated: session, publishedAs: feedItemId };
  });

  const statusChanged = current.status !== updated.status;
  const exercisesTouched = structure !== null;

  if (publishedAs) {
    await auditPublication(userId, id, publishedAs);
  }

  if (completing) {
    scheduleGamificationReconciliation(userId, id, fullGamificationRebuild);
  }

  if (statusChanged || exercisesTouched) {
    await refreshSessionSummary();
  }

  await insertAudit({
    actorUserId: userId,
    entityType: "sessions",
    action: "update",
    entityId: id,
    metadata: {
      changes: dto,
      exercise_count: dto.exercises ? dto.exercises.length : undefined,
    },
  });

  return updated;
}

export { cloneOne, applyRecurrence } from "./sessions.clone.service.js";

export async function cancelOne(userId: string, id: string): Promise<void> {
  const current = await getSessionById(id, userId);
  if (!current) {
    throw new HttpError(404, "E.SESSION.NOT_FOUND", "SESSION_NOT_FOUND");
  }
  if (current.status === "completed") {
    throw new HttpError(
      400,
      "E.SESSION.CANNOT_CANCEL_COMPLETED",
      "Completed sessions cannot be canceled",
    );
  }

  // Deleting a session archives the workout saved from it, in the same
  // transaction (ADR-052).
  const affected = await db.transaction(async (trx) => {
    const cancelled = await cancelSession(id, userId, trx);
    if (cancelled > 0) {
      await archiveWorkoutsForSession(id, trx);
      await reconcileSessionPublication(userId, id, "canceled", current.visibility, trx);
      if (current.plan_id) {
        await recomputeProgress(userId, current.plan_id, trx);
      }
    }
    return cancelled;
  });
  if (affected === 0) {
    throw new HttpError(404, "E.SESSION.NOT_FOUND", "SESSION_NOT_FOUND");
  }

  await insertAudit({
    actorUserId: userId,
    entityType: "sessions",
    action: "cancel",
    entityId: id,
  });

  await refreshSessionSummary();
}

export async function reopenOne(userId: string, id: string): Promise<SessionWithExercises> {
  const current = await getSessionById(id, userId);
  if (!current) {
    throw new HttpError(404, "E.SESSION.NOT_FOUND", "SESSION_NOT_FOUND");
  }
  if (current.status !== "completed") {
    throw new HttpError(
      409,
      "E.SESSION.REOPEN_NOT_COMPLETED",
      "Only completed sessions can be reopened.",
    );
  }

  const reopened = await db.transaction(async (trx) => {
    const affected = await updateSession(
      id,
      userId,
      {
        status: "in_progress",
        completed_at: null,
        completion_outcome: null,
        points: null,
        gamification_rebuild_required: true,
      },
      trx,
    );
    if (affected === 0) {
      throw new HttpError(404, "E.SESSION.NOT_FOUND", "SESSION_NOT_FOUND");
    }
    await markGamificationStale(userId, true, trx);
    if (current.plan_id) {
      await recomputeProgress(userId, current.plan_id, trx);
    }

    const session = await getSessionWithDetails(id, userId, {}, trx);
    if (!session) {
      throw new HttpError(500, "E.SESSION.UPDATE_FAILED", "SESSION_UPDATE_FAILED");
    }
    await reconcileSessionPublication(userId, id, session.status, session.visibility, trx);
    return session;
  });

  await refreshSessionSummary();
  scheduleGamificationReconciliation(userId, undefined, true);

  await insertAudit({
    actorUserId: userId,
    entityType: "sessions",
    action: "reopen",
    entityId: id,
    metadata: {
      previous_status: current.status,
      previous_completed_at: current.completed_at ?? null,
      reason: "workout_record_correction",
    },
  });

  return reopened;
}
