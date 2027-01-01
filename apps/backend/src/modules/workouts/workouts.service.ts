import { asSavedWorkout } from "../sessions/sessions.normalization.js";
import { blockInputsOf } from "../sessions/sessions.blocks.js";
import { v4 as uuidv4 } from "uuid";
import { isUniqueViolation } from "../../utils/database-errors.js";
import { HttpError } from "../../utils/http.js";
import { insertAudit } from "../common/audit.util.js";
import { cloneOne } from "../sessions/sessions.clone.service.js";
import { createOne } from "../sessions/sessions.service.js";
import {
  findOverlappingSessions,
  getSessionById,
  getSessionWithDetails,
} from "../sessions/sessions.repository.js";
import type { SessionSetPlannedValues, SessionWithExercises } from "../sessions/sessions.types.js";
import { assertVisibilityAllowed } from "../users/users.age-policy.js";
import {
  archiveWorkout,
  countSessionExercises,
  findActiveWorkoutBySource,
  findExerciseTypeCodes,
  findVisibleWorkoutCard,
  findVisibleWorkoutCards,
  findWorkoutExercises,
  insertWorkout,
  listWorkoutCards,
  updateWorkout,
  type WorkoutCardRow,
} from "./workouts.repository.js";
import { WORKOUT_NAME_LIMITS } from "./workouts.schemas.js";
import type {
  WorkoutCard,
  WorkoutCopyRow,
  WorkoutDetail,
  WorkoutList,
  WorkoutListScope,
  WorkoutStructureInput,
  WorkoutVisibility,
} from "./workouts.types.js";

const EMPTY_TARGET: SessionSetPlannedValues = {
  reps: null,
  weight_kg: null,
  distance_m: null,
  duration_sec: null,
  rpe: null,
  rest_sec: null,
};

function notFound(): HttpError {
  return new HttpError(404, "E.WORKOUT.NOT_FOUND", "WORKOUT_NOT_FOUND");
}

function toCard(row: WorkoutCardRow, viewerId: string): WorkoutCard {
  return {
    id: row.id,
    name: row.name,
    visibility: row.visibility,
    owner:
      row.owner_id === null
        ? null
        : {
            id: row.owner_id,
            username: row.owner_username,
            displayName: row.owner_display_name,
          },
    description: row.description ?? null,
    isOwner: row.owner_id === viewerId,
    plannedDurationMin: row.planned_duration_min,
    exerciseCount: Number(row.exercise_count),
    typeCodes: row.type_codes ?? [],
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

async function loadVisibleCard(viewerId: string, id: string): Promise<WorkoutCardRow> {
  const row = await findVisibleWorkoutCard(viewerId, id);
  if (!row) {
    throw notFound();
  }
  return row;
}

async function loadOwnCard(ownerId: string, id: string): Promise<WorkoutCardRow> {
  const row = await loadVisibleCard(ownerId, id);
  if (row.owner_id !== ownerId) {
    throw notFound();
  }
  return row;
}

/**
 * Saves one of the athlete's sessions as a reusable workout (ADR-052, US-4.6-AC01).
 * Saving the same session again returns the workout already saved from it. A canceled
 * session is deleted, so it is not found like any other missing session.
 */
export async function saveWorkout(
  userId: string,
  dto: { session_id: string; name?: string },
): Promise<{ workout: WorkoutCard; created: boolean }> {
  const session = await getSessionById(dto.session_id, userId);
  if (!session) {
    throw new HttpError(404, "E.SESSION.NOT_FOUND", "SESSION_NOT_FOUND");
  }
  if ((await countSessionExercises(session.id)) === 0) {
    throw new HttpError(422, "E.WORKOUT.NO_EXERCISES", "WORKOUT_NO_EXERCISES");
  }

  const existing = await findActiveWorkoutBySource(session.id);
  if (existing) {
    return { workout: toCard(await loadOwnCard(userId, existing.id), userId), created: false };
  }

  const name = (dto.name ?? session.title ?? "").trim();
  if (name.length < WORKOUT_NAME_LIMITS.minLength || name.length > WORKOUT_NAME_LIMITS.maxLength) {
    throw new HttpError(422, "E.WORKOUT.NAME_REQUIRED", "WORKOUT_NAME_REQUIRED");
  }

  let workoutId: string;
  try {
    const created = await insertWorkout({
      id: uuidv4(),
      owner_id: userId,
      source_session_id: session.id,
      name,
      visibility: "private",
    });
    workoutId = created.id;
  } catch (error) {
    // Two saves of the same session raced: the other one won.
    const winner = isUniqueViolation(error)
      ? await findActiveWorkoutBySource(session.id)
      : undefined;
    if (!winner) {
      throw error;
    }
    return { workout: toCard(await loadOwnCard(userId, winner.id), userId), created: false };
  }

  await insertAudit({
    actorUserId: userId,
    entityType: "workout_templates",
    action: "workout.save",
    entityId: workoutId,
    metadata: { source_session_id: session.id },
  });

  return { workout: toCard(await loadOwnCard(userId, workoutId), userId), created: true };
}

/** The athlete's own workouts or other public ones, newest first, or the global ones by name. */
export async function listWorkouts(
  viewerId: string,
  scope: WorkoutListScope,
  limit: number,
  offset: number,
): Promise<WorkoutList> {
  const { rows, total } = await listWorkoutCards(viewerId, scope, limit, offset);
  return { data: rows.map((row) => toCard(row, viewerId)), total, limit, offset };
}

function plannedStructure(
  session: SessionWithExercises,
  typeCodes: Map<string, string>,
): Pick<WorkoutDetail, "exercises" | "blocks"> {
  return {
    exercises: [...session.exercises]
      .sort((a, b) => a.order_index - b.order_index)
      .map((exercise) => ({
        order: exercise.order_index,
        exerciseId: exercise.exercise_id ?? null,
        name: exercise.exercise_name ?? null,
        typeCode: exercise.exercise_id ? (typeCodes.get(exercise.exercise_id) ?? null) : null,
        blockId: exercise.block_id,
        distanceProfile: exercise.distance_profile ?? null,
        measure: exercise.measure ?? null,
        // Only the prescription: what the owner actually did is never shown.
        sets: [...exercise.sets]
          .sort((a, b) => a.order_index - b.order_index)
          .map((set) => ({ order: set.order_index, planned: set.planned })),
      })),
    blocks: session.blocks,
  };
}

/**
 * What a session planned, for showing it to another athlete; undefined when the
 * session no longer exists. The caller checks first that the viewer may see it.
 * `savedAt` leaves out work added later, as in a Library workout.
 */
export async function readPlannedStructure(
  sessionId: string,
  ownerId: string,
  savedAt: Date | string = new Date(),
): Promise<Pick<WorkoutDetail, "exercises" | "blocks"> | undefined> {
  const session = await getSessionWithDetails(sessionId, ownerId);
  if (!session) {
    return undefined;
  }
  const typeCodes = await findExerciseTypeCodes(
    session.exercises.flatMap((exercise) => (exercise.exercise_id ? [exercise.exercise_id] : [])),
  );
  return plannedStructure(asSavedWorkout(session, savedAt, { withResults: false }), typeCodes);
}

/** The structure of a global or copied workout in the shape of every other one (ADR-086). */
export async function storedStructure({
  exercises,
  blocks,
}: WorkoutStructureInput): Promise<Pick<WorkoutDetail, "exercises" | "blocks">> {
  const known = await findWorkoutExercises(
    exercises.flatMap(({ exercise_id }) => exercise_id ?? []),
  );
  return {
    exercises: exercises.map(({ exercise_id, exercise_name, order, block_ref, sets = [] }) => ({
      order,
      exerciseId: exercise_id ?? null,
      name: exercise_name ?? null,
      typeCode: null,
      distanceProfile: null,
      measure: null,
      ...known.get(exercise_id ?? ""),
      blockId: block_ref ? String(block_ref) : null,
      sets: sets.map((set) => ({
        order: set.order,
        planned: { ...EMPTY_TARGET, ...set.planned },
      })),
    })),
    blocks: blocks.map((block) => ({
      id: String(block.ref),
      kind: block.kind,
      name: block.name ?? null,
      rounds: block.rounds,
      work_sec: block.work_sec ?? null,
      rest_sec: block.rest_sec ?? null,
      round_rest_sec: block.round_rest_sec ?? null,
    })),
  };
}

const cardStructure = (row: WorkoutCardRow) =>
  row.owner_id === null
    ? storedStructure(row.structure)
    : readPlannedStructure(row.source_session_id, row.owner_id, row.created_at);

/**
 * Copies of these workouts for a program of the viewer, by the id of the original
 * (ADR-086). Like any view of another athlete's workout, they hold only the plan.
 * Workouts the viewer can't see are missing.
 */
export async function copyVisibleWorkouts(
  viewerId: string,
  ids: string[],
): Promise<Map<string, WorkoutCopyRow>> {
  const timestamp = new Date().toISOString();
  const copies = new Map<string, WorkoutCopyRow>();
  for (const row of await findVisibleWorkoutCards(viewerId, ids)) {
    const structure = await cardStructure(row);
    if (!structure) {
      continue;
    }
    const { blocks, refOf } = blockInputsOf(structure.blocks);
    copies.set(row.id, {
      id: uuidv4(),
      owner_id: viewerId,
      source_session_id: null,
      copied_from_id: row.id,
      name: row.name,
      description: row.description ?? null,
      visibility: "private",
      planned_duration_min: row.planned_duration_min,
      structure: {
        blocks,
        exercises: structure.exercises.map((exercise) => ({
          exercise_id: exercise.exerciseId,
          exercise_name: exercise.name,
          order: exercise.order,
          block_ref: refOf(exercise.blockId),
          sets: exercise.sets,
        })),
      },
      created_at: timestamp,
      updated_at: timestamp,
      archived_at: null,
    });
  }
  return copies;
}

/** A visible workout with its planned structure (US-4.6-AC02). */
export async function getWorkout(viewerId: string, id: string): Promise<WorkoutDetail> {
  const row = await loadVisibleCard(viewerId, id);
  const structure = await cardStructure(row);
  if (!structure) {
    throw notFound();
  }
  return { ...toCard(row, viewerId), ...structure };
}

export async function renameOrShareWorkout(
  ownerId: string,
  id: string,
  changes: { name?: string; visibility?: WorkoutVisibility },
): Promise<WorkoutCard> {
  await loadOwnCard(ownerId, id);
  // FR-017: sharing a workout publicly is for adults only; renaming and
  // making it private stay open.
  await assertVisibilityAllowed(ownerId, changes.visibility);
  const updated = await updateWorkout(id, ownerId, changes);
  if (!updated) {
    throw notFound();
  }
  await insertAudit({
    actorUserId: ownerId,
    entityType: "workout_templates",
    action: "workout.update",
    entityId: id,
    metadata: { ...changes },
  });
  return toCard(await loadOwnCard(ownerId, id), ownerId);
}

/** Removes a workout from the Library; its session stays as it is (US-4.6-AC04). */
export async function removeWorkout(ownerId: string, id: string): Promise<void> {
  const archived = await archiveWorkout(id, ownerId);
  if (archived === 0) {
    throw notFound();
  }
  await insertAudit({
    actorUserId: ownerId,
    entityType: "workout_templates",
    action: "workout.archive",
    entityId: id,
  });
}

/**
 * Plans a visible workout as a new private session at the chosen time
 * (US-4.6-AC03): its exercises, planned sets and blocks, none of what was done,
 * outside any plan. A time that overlaps another of the athlete's sessions is
 * refused, as on the calendar.
 */
export async function planWorkout(
  viewerId: string,
  id: string,
  plannedAt: string,
): Promise<SessionWithExercises> {
  const row = await loadVisibleCard(viewerId, id);
  const start = new Date(plannedAt).toISOString();

  const conflicts = await findOverlappingSessions(viewerId, [
    { start, durationMin: row.planned_duration_min },
  ]);
  if (conflicts.length > 0) {
    throw new HttpError(
      422,
      "E.SESSION.SCHEDULE_CONFLICT",
      "Another session is planned during this time",
      { conflictingSessionIds: conflicts.map((conflict) => conflict.id) },
    );
  }

  if (row.owner_id === null) {
    return createOne(
      viewerId,
      {
        title: row.name,
        notes: row.description,
        planned_at: start,
        planned_duration_min: row.planned_duration_min,
        visibility: "private",
        ...row.structure,
      },
      { templateId: row.id },
    );
  }

  const ownWorkout = row.owner_id === viewerId;
  return cloneOne(
    viewerId,
    row.source_session_id,
    {
      planned_at: start,
      title: row.name,
      plan_id: null,
      visibility: "private",
      recurrence_rule: null,
      include_actual: false,
      // Another athlete's notes stay theirs: a public workout shares only its structure.
      ...(ownWorkout ? {} : { notes: null }),
    },
    {
      sharedSourceOwnerId: ownWorkout ? undefined : row.owner_id,
      templateId: row.id,
      workoutSavedAt: row.created_at,
    },
  );
}
