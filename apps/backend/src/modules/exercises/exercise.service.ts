import { v4 as uuidv4 } from "uuid";
import { db } from "../../db/connection.js";
import { isUniqueViolation } from "../../utils/database-errors.js";
import { HttpError } from "../../utils/http.js";
import { insertAudit } from "../common/audit.util.js";
import {
  listExercises,
  getExercise,
  createExercise,
  updateExercise,
  archiveExercise,
  getExerciseRaw,
  isExerciseUsed,
} from "./exercise.repository.js";
import type {
  CreateExerciseDTO,
  UpdateExerciseDTO,
  ExerciseQuery,
  PaginatedResult,
  Exercise,
} from "./exercise.types.js";

const ERROR_NOT_FOUND = "EXERCISE_NOT_FOUND";
const ERROR_FORBIDDEN = "EXERCISE_FORBIDDEN";
const ERROR_DUPLICATE = "EXERCISE_DUPLICATE";
const ERROR_SECOND_EQUALS_MAIN = "EXERCISE_SECOND_EQUALS_MAIN";
const ERROR_MEASURE_IN_USE = "EXERCISE_MEASURE_IN_USE";

/** The index that keeps names unique per owner when two requests arrive together. */
const NAME_UNIQUE_INDEX = "exercises_owner_name_active_unique";

function duplicateName(): HttpError {
  return new HttpError(409, ERROR_DUPLICATE, "EXERCISE_DUPLICATE");
}

/** Runs a write and answers a name the owner already uses with the usual 409. */
async function withUniqueName<T>(write: () => Promise<T>): Promise<T> {
  try {
    return await write();
  } catch (error) {
    if (isUniqueViolation(error, NAME_UNIQUE_INDEX)) {
      throw duplicateName();
    }
    throw error;
  }
}

function sanitizeNullable(value?: string | null): string | null {
  if (value === undefined || value === null) {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length ? trimmed : null;
}

/** A second Vibe or body part says something only if it differs from the main one. */
function ensureSecondDiffers(
  exercise: Pick<Exercise, "main_vibe" | "second_vibe" | "main_body_part" | "auxiliary_body_part">,
) {
  if (
    exercise.second_vibe === exercise.main_vibe ||
    (exercise.auxiliary_body_part !== null &&
      exercise.auxiliary_body_part === exercise.main_body_part)
  ) {
    throw new HttpError(422, ERROR_SECOND_EQUALS_MAIN, "EXERCISE_SECOND_EQUALS_MAIN");
  }
}

async function ensureNameUnique(ownerId: string | null, name: string, excludeId?: string) {
  const query = db<Exercise>("exercises")
    .whereRaw("lower(btrim(name)) = lower(btrim(?))", [name])
    .andWhere((builder) => {
      if (ownerId === null) {
        builder.whereNull("owner_id");
      } else {
        builder.where("owner_id", ownerId);
      }
    })
    .whereNull("archived_at");

  if (excludeId) {
    query.andWhereNot({ id: excludeId });
  }

  const existing = await query.first<Exercise>();
  if (existing) {
    throw duplicateName();
  }
}

/** Global exercises reach every athlete, so each change to one is recorded. */
async function auditGlobalChange(
  action: "create" | "update" | "archive",
  exercise: Pick<Exercise, "id" | "name" | "owner_id">,
  actorUserId: string,
) {
  if (exercise.owner_id === null) {
    await insertAudit({
      actorUserId,
      entityType: "exercises",
      action,
      entityId: exercise.id,
      metadata: { name: exercise.name },
    });
  }
}

export async function getAll(
  userId: string,
  query: ExerciseQuery,
  isAdmin = false,
): Promise<PaginatedResult<Exercise>> {
  return listExercises(userId, query, isAdmin);
}

export async function getOne(id: string, userId: string, isAdmin = false): Promise<Exercise> {
  const exercise = isAdmin ? await getExerciseRaw(id) : await getExercise(id, userId);
  const canRead =
    exercise && (exercise.owner_id === null || exercise.owner_id === userId || exercise.is_public);

  if (!exercise || (!isAdmin && (!canRead || exercise.archived_at))) {
    throw new HttpError(404, ERROR_NOT_FOUND, "EXERCISE_NOT_FOUND");
  }
  return exercise;
}

export async function createOne(
  userId: string,
  dto: CreateExerciseDTO,
  isAdmin = false,
): Promise<Exercise> {
  if (!isAdmin) {
    if (dto.owner_id && dto.owner_id !== userId) {
      throw new HttpError(403, ERROR_FORBIDDEN, "EXERCISE_FORBIDDEN");
    }
    if (dto.owner_id === null) {
      throw new HttpError(403, ERROR_FORBIDDEN, "EXERCISE_FORBIDDEN");
    }
  }

  const resolvedOwnerId = isAdmin ? (dto.owner_id === undefined ? null : dto.owner_id) : userId;

  await ensureNameUnique(resolvedOwnerId, dto.name);

  const exercise: Exercise = {
    id: uuidv4(),
    name: dto.name.trim(),
    measure: dto.measure,
    main_vibe: dto.main_vibe,
    second_vibe: dto.second_vibe ?? null,
    main_body_part: dto.main_body_part ?? null,
    auxiliary_body_part: dto.auxiliary_body_part ?? null,
    owner_id: resolvedOwnerId,
    equipment: [...new Set(dto.equipment ?? [])],
    is_public: dto.is_public ?? (resolvedOwnerId === null ? true : false),
    description_en: sanitizeNullable(dto.description_en),
    description_de: sanitizeNullable(dto.description_de),
    distance_profile: dto.distance_profile ?? null,
    archived_at: null,
  };

  ensureSecondDiffers(exercise);
  await withUniqueName(() => createExercise(exercise));

  let created: Exercise | undefined;
  if (isAdmin && resolvedOwnerId !== null && resolvedOwnerId !== userId) {
    created = await getExerciseRaw(exercise.id);
  } else {
    const scopeId = resolvedOwnerId ?? userId;
    created = await getExercise(exercise.id, scopeId);
  }

  if (!created) {
    throw new HttpError(500, "EXERCISE_CREATE_FAILED", "EXERCISE_CREATE_FAILED");
  }

  await auditGlobalChange("create", created, userId);
  return created;
}

export async function updateOne(
  id: string,
  userId: string,
  dto: UpdateExerciseDTO,
  isAdmin = false,
) {
  const existing = await getExerciseRaw(id);
  if (!existing) {
    throw new HttpError(404, ERROR_NOT_FOUND, "EXERCISE_NOT_FOUND");
  }

  const ownerId = existing.owner_id ?? null;
  if (!isAdmin) {
    if (ownerId === null || ownerId !== userId) {
      throw new HttpError(403, ERROR_FORBIDDEN, "EXERCISE_FORBIDDEN");
    }
  }

  // Recorded sets would lose their meaning (ADR-085).
  if (dto.measure && dto.measure !== existing.measure && (await isExerciseUsed(id))) {
    throw new HttpError(409, ERROR_MEASURE_IN_USE, "EXERCISE_MEASURE_IN_USE");
  }

  if (dto.name) {
    await ensureNameUnique(ownerId, dto.name, id);
  }

  const { name, description_en, description_de, equipment, ...fields } = dto;
  const updates: Partial<Exercise> = {
    ...fields,
    ...(name === undefined ? {} : { name: name.trim() }),
    ...(equipment === undefined ? {} : { equipment: [...new Set(equipment)] }),
    ...(description_en === undefined ? {} : { description_en: sanitizeNullable(description_en) }),
    ...(description_de === undefined ? {} : { description_de: sanitizeNullable(description_de) }),
  };
  ensureSecondDiffers({ ...existing, ...updates });

  const affected = await withUniqueName(() => updateExercise(id, updates));
  if (affected === 0) {
    throw new HttpError(404, ERROR_NOT_FOUND, "EXERCISE_NOT_FOUND");
  }

  if (isAdmin) {
    const refreshed = await getExerciseRaw(id);
    if (!refreshed) {
      throw new HttpError(500, "EXERCISE_REFRESH_FAILED", "EXERCISE_REFRESH_FAILED");
    }
    await auditGlobalChange("update", refreshed, userId);
    return refreshed;
  }

  const refreshed = await getExercise(id, userId);
  if (!refreshed) {
    throw new HttpError(500, "EXERCISE_REFRESH_FAILED", "EXERCISE_REFRESH_FAILED");
  }
  return refreshed;
}

export async function archiveOne(id: string, userId: string, isAdmin = false): Promise<void> {
  const existing = await getExerciseRaw(id);
  if (!existing) {
    throw new HttpError(404, ERROR_NOT_FOUND, "EXERCISE_NOT_FOUND");
  }

  const ownerId = existing.owner_id ?? null;
  if (!isAdmin) {
    if (ownerId === null || ownerId !== userId) {
      throw new HttpError(403, ERROR_FORBIDDEN, "Cannot archive this exercise");
    }
  }

  const affected = await archiveExercise(id);
  if (affected === 0) {
    throw new HttpError(404, ERROR_NOT_FOUND, "EXERCISE_NOT_FOUND");
  }
  await auditGlobalChange("archive", { ...existing, owner_id: ownerId }, userId);
}
