import { v4 as uuidv4 } from "uuid";
import { db } from "../../db/connection.js";
import { HttpError } from "../../utils/http.js";
import { insertAudit } from "../common/audit.util.js";
import { recomputeProgress } from "../plans/plans.service.js";
import {
  createSession,
  getSessionWithDetails,
  refreshSessionSummary,
  replaceSessionExercises,
  findOverlappingSessions,
} from "./sessions.repository.js";
import type {
  CloneSessionDTO,
  Session,
  SessionRecurrenceDTO,
  SessionWithExercises,
} from "./sessions.types.js";
import {
  asSavedWorkout,
  cloneExerciseInputsForReuse,
  convertExistingExerciseToInput,
  ensurePlanExists,
  trimToNull,
} from "./sessions.normalization.js";
import { blockInputsOf, normalizeSessionStructure } from "./sessions.blocks.js";
import { assertVisibilityAllowed, visibilityForAccount } from "../users/users.age-policy.js";

/** Who owns the source when it isn't the athlete making the copy (issue 366). */
export interface CloneSourceOptions {
  /**
   * Owner of a shared source session. The caller must already have checked that
   * the athlete may see it. The copy then records `source_session_id`.
   */
  sharedSourceOwnerId?: string;
  /** ADR-052: the reusable workout the copy is planned from; recorded as `template_id`. */
  templateId?: string;
  /** When that workout was saved: later additions to its session are not part of it. */
  workoutSavedAt?: Date | string;
}

export async function cloneOne(
  userId: string,
  sourceId: string,
  dto: CloneSessionDTO,
  options: CloneSourceOptions = {},
): Promise<SessionWithExercises> {
  const sourceOwnerId = options.sharedSourceOwnerId ?? userId;
  const isSharedSource = sourceOwnerId !== userId;
  const stored = await getSessionWithDetails(sourceId, sourceOwnerId);
  if (!stored) {
    throw new HttpError(404, "E.SESSION.NOT_FOUND", "SESSION_NOT_FOUND");
  }
  // Another athlete's workout shares its plan, never what they did (ADR-052 §4).
  const source = options.workoutSavedAt
    ? asSavedWorkout(stored, options.workoutSavedAt, { withResults: !isSharedSource })
    : stored;

  // A shared source belongs to someone else: never carry over their plan or
  // what they actually did, and keep the copy private unless asked otherwise.
  const includeActual = isSharedSource ? false : (dto.include_actual ?? false);
  const inheritedPlanId = isSharedSource ? null : (source.plan_id ?? null);
  const targetPlanId = dto.plan_id !== undefined ? (dto.plan_id ?? null) : inheritedPlanId;
  const planChanged = isSharedSource || targetPlanId !== (source.plan_id ?? null);

  const sourceBlocks = blockInputsOf(source.blocks ?? []);
  const structure = normalizeSessionStructure(
    source.exercises.map((exercise) =>
      convertExistingExerciseToInput(exercise, includeActual, sourceBlocks.refOf),
    ),
    sourceBlocks.blocks,
  );

  let plannedAt: string;
  if (dto.planned_at) {
    plannedAt = new Date(dto.planned_at).toISOString();
  } else if (dto.date_offset_days !== undefined) {
    const base = new Date(source.planned_at);
    base.setUTCDate(base.getUTCDate() + dto.date_offset_days);
    plannedAt = base.toISOString();
  } else {
    plannedAt = new Date(source.planned_at).toISOString();
  }

  // FR-017: a requested visibility beyond private is for adults only; an
  // inherited one falls back to private for a restricted account (ADR-056).
  await assertVisibilityAllowed(userId, dto.visibility);
  const visibility =
    dto.visibility ??
    (await visibilityForAccount(
      userId,
      (isSharedSource ? "private" : source.visibility) ?? "private",
    ));

  const sessionId = uuidv4();
  const timestamp = new Date().toISOString();
  const row: Session = {
    id: sessionId,
    owner_id: userId,
    plan_id: targetPlanId ?? null,
    title: dto.title !== undefined ? trimToNull(dto.title) : trimToNull(source.title ?? null),
    planned_at: plannedAt,
    planned_duration_min: source.planned_duration_min,
    status: "planned",
    visibility,
    notes: dto.notes !== undefined ? trimToNull(dto.notes) : trimToNull(source.notes ?? null),
    recurrence_rule:
      dto.recurrence_rule !== undefined
        ? trimToNull(dto.recurrence_rule)
        : trimToNull(source.recurrence_rule ?? null),
    source_session_id: isSharedSource ? source.id : null,
    template_id: options.templateId ?? null,
    created_at: timestamp,
    updated_at: timestamp,
  };

  const cloned = await db.transaction(async (trx) => {
    if (planChanged && targetPlanId) {
      await ensurePlanExists(trx, targetPlanId, userId);
    }

    await createSession(row, trx);
    if (structure.exercises.length > 0) {
      await replaceSessionExercises(trx, sessionId, structure);
    }
    if (targetPlanId) {
      await recomputeProgress(userId, targetPlanId, trx);
    }

    const session = await getSessionWithDetails(sessionId, userId, {}, trx);
    if (!session) {
      throw new HttpError(500, "E.SESSION.CLONE_FAILED", "SESSION_CLONE_FAILED");
    }
    return session;
  });

  await insertAudit({
    actorUserId: userId,
    entityType: "sessions",
    action: "clone",
    entityId: sessionId,
    metadata: {
      source_id: sourceId,
      shared_source: isSharedSource,
      plan_id: cloned.plan_id,
      include_actual: includeActual,
      template_id: options.templateId ?? null,
    },
  });

  if (structure.exercises.length > 0) {
    await refreshSessionSummary();
  }

  return cloned;
}

function addDays(base: Date, days: number): Date {
  const clone = new Date(base.getTime());
  clone.setUTCDate(clone.getUTCDate() + days);
  return clone;
}

export async function applyRecurrence(
  userId: string,
  sourceId: string,
  dto: SessionRecurrenceDTO,
): Promise<SessionWithExercises[]> {
  if (!Number.isInteger(dto.occurrences) || dto.occurrences < 1 || dto.occurrences > 52) {
    throw new HttpError(
      400,
      "E.SESSION.RECURRENCE_INVALID",
      "occurrences must be between 1 and 52",
    );
  }

  if (!Number.isInteger(dto.offset_days) || dto.offset_days < 1 || dto.offset_days > 180) {
    throw new HttpError(
      400,
      "E.SESSION.RECURRENCE_INVALID",
      "offset_days must be between 1 and 180",
    );
  }

  if (dto.offset_days * dto.occurrences > 365) {
    throw new HttpError(400, "E.SESSION.RECURRENCE_INVALID", "SESSION_RECURRENCE_INVALID");
  }

  const source = await getSessionWithDetails(sourceId, userId);
  if (!source) {
    throw new HttpError(404, "E.SESSION.NOT_FOUND", "SESSION_NOT_FOUND");
  }
  if (source.status === "canceled") {
    throw new HttpError(400, "E.SESSION.RECURRENCE_SOURCE_INVALID", "SESSION_INVALID_SOURCE");
  }

  const includeActual = dto.include_actual ?? false;
  const targetPlanId = dto.plan_id !== undefined ? (dto.plan_id ?? null) : (source.plan_id ?? null);

  const sourceBlocks = blockInputsOf(source.blocks ?? []);
  const baseExercisesInput = source.exercises
    ? source.exercises.map((exercise) =>
        convertExistingExerciseToInput(exercise, includeActual, sourceBlocks.refOf),
      )
    : [];

  const baseDate = new Date(source.planned_at);
  if (Number.isNaN(baseDate.getTime())) {
    throw new HttpError(500, "E.SESSION.INVALID_SOURCE", "SESSION_INVALID_SOURCE");
  }

  let startDate: Date | null = null;
  if (dto.start_from) {
    startDate = new Date(dto.start_from);
    if (Number.isNaN(startDate.getTime())) {
      throw new HttpError(
        400,
        "E.SESSION.RECURRENCE_INVALID_START",
        "start_from must be a valid date",
      );
    }
  }

  const plannedDates: string[] = [];
  for (let index = 0; index < dto.occurrences; index += 1) {
    const reference = startDate ? startDate : baseDate;
    const increment = startDate ? dto.offset_days * index : dto.offset_days * (index + 1);
    const target = addDays(reference, increment);
    plannedDates.push(target.toISOString());
  }

  const baseIso = baseDate.toISOString();
  if (plannedDates.includes(baseIso)) {
    throw new HttpError(
      400,
      "E.SESSION.RECURRENCE_INVALID_START",
      "Recurrence would duplicate the source session date",
    );
  }

  const conflicts = (
    await findOverlappingSessions(
      userId,
      plannedDates.map((start) => ({ start, durationMin: source.planned_duration_min })),
    )
  ).map(({ planned_at }) => planned_at);
  if (conflicts.length > 0) {
    throw new HttpError(
      409,
      "E.SESSION.RECURRENCE_CONFLICT",
      "A session already exists for one or more target dates",
      { conflicts },
    );
  }

  // FR-017, as in cloneOne.
  await assertVisibilityAllowed(userId, dto.visibility);
  const visibility =
    dto.visibility ?? (await visibilityForAccount(userId, source.visibility ?? "private"));

  const timestamp = new Date().toISOString();

  const clones = await db.transaction(async (trx) => {
    const createdSessionIds: string[] = [];
    if (targetPlanId) {
      await ensurePlanExists(trx, targetPlanId, userId);
    }

    for (const plannedAt of plannedDates) {
      const sessionId = uuidv4();
      const row: Session = {
        id: sessionId,
        owner_id: userId,
        plan_id: targetPlanId ?? null,
        title: dto.title !== undefined ? trimToNull(dto.title) : trimToNull(source.title ?? null),
        planned_at: plannedAt,
        planned_duration_min: source.planned_duration_min,
        status: "planned",
        visibility,
        notes: dto.notes !== undefined ? trimToNull(dto.notes) : trimToNull(source.notes ?? null),
        recurrence_rule:
          dto.recurrence_rule !== undefined
            ? trimToNull(dto.recurrence_rule)
            : trimToNull(source.recurrence_rule ?? null),
        created_at: timestamp,
        updated_at: timestamp,
      };

      await createSession(row, trx);

      if (baseExercisesInput.length > 0) {
        const normalized = normalizeSessionStructure(
          cloneExerciseInputsForReuse(baseExercisesInput),
          sourceBlocks.blocks,
        );
        if (normalized.exercises.length > 0) {
          await replaceSessionExercises(trx, sessionId, normalized);
        }
      }

      createdSessionIds.push(sessionId);
    }
    if (targetPlanId) {
      await recomputeProgress(userId, targetPlanId, trx);
    }

    const sessions: SessionWithExercises[] = [];
    for (const id of createdSessionIds) {
      const session = await getSessionWithDetails(id, userId, {}, trx);
      if (!session) {
        throw new HttpError(
          500,
          "E.SESSION.RECURRENCE_LOAD_FAILED",
          "Unable to load created recurrence session",
        );
      }
      sessions.push(session);
    }
    return sessions;
  });

  await insertAudit({
    actorUserId: userId,
    entityType: "sessions",
    action: "recurrence_create",
    entityId: sourceId,
    metadata: {
      occurrences: dto.occurrences,
      offset_days: dto.offset_days,
      planned_dates: plannedDates,
      include_actual: includeActual,
      plan_id: targetPlanId,
    },
  });

  await refreshSessionSummary();

  return clones;
}
