import type { Knex } from "knex";
import { db } from "../../db/connection.js";
import type { Exercise, ExerciseQuery, PaginatedResult } from "./exercise.types.js";

/** The API's exercise shape; the table keeps the text in `description`. */
const exerciseColumns = () => [
  "id",
  "owner_id",
  "name",
  "measure",
  "main_vibe",
  "second_vibe",
  "main_body_part",
  "auxiliary_body_part",
  "equipment",
  "is_public",
  db.raw("description as description_en"),
  db.raw("NULL as description_de"),
  "distance_profile",
  "created_at",
  "updated_at",
  "archived_at",
];

/** Values of the main column first, then those that only have it as their second one. */
interface MainOrSecond {
  main: string;
  second: string;
  value: string;
}

function applyOwnershipFilter(
  query: Knex.QueryBuilder<Exercise, Exercise[]>,
  userId: string,
  isAdmin: boolean,
  ownerFilter?: string | null,
) {
  if (isAdmin) {
    if (ownerFilter === null) {
      query.whereNull("owner_id");
    } else if (ownerFilter) {
      query.where({ owner_id: ownerFilter });
    }
    return;
  }

  query.where((builder) => {
    builder.whereNull("owner_id").orWhere("owner_id", userId).orWhere("is_public", true);
  });
}

export async function listExercises(
  userId: string,
  queryParams: ExerciseQuery,
  isAdmin: boolean,
): Promise<PaginatedResult<Exercise>> {
  const {
    q,
    measure,
    vibe,
    body_part,
    equipment,
    include_archived,
    limit = 20,
    offset = 0,
    owner_id,
    is_public,
  } = queryParams;

  const baseQuery = db<Exercise>("exercises");
  applyOwnershipFilter(baseQuery, userId, isAdmin, owner_id);

  if (!include_archived) {
    baseQuery.whereNull("archived_at");
  }
  if (measure) {
    baseQuery.andWhere("measure", measure);
  }
  const ranked: MainOrSecond[] = [];
  if (vibe) {
    ranked.push({ main: "main_vibe", second: "second_vibe", value: vibe });
  }
  if (body_part) {
    ranked.push({ main: "main_body_part", second: "auxiliary_body_part", value: body_part });
  }
  for (const { main, second, value } of ranked) {
    baseQuery.andWhere((match) => {
      void match.where(main, value).orWhere(second, value);
    });
  }
  if (equipment) {
    baseQuery.andWhereRaw("equipment @> ARRAY[?]::text[]", [equipment]);
  }
  if (typeof is_public === "boolean") {
    baseQuery.andWhere("is_public", is_public);
  }
  if (q) {
    baseQuery.andWhere(function () {
      this.whereILike("name", `%${q}%`).orWhereILike("description", `%${q}%`);
    });
  }

  const totalRow = await baseQuery.clone().count<{ count: string }[]>("* as count");
  const total = totalRow.length ? parseInt(totalRow[0].count, 10) : 0;

  const page = baseQuery.clone().select(exerciseColumns());
  for (const { main, value } of ranked) {
    page.orderByRaw("(??) IS NOT DISTINCT FROM ? DESC", [main, value]);
  }
  const data = await page.orderBy("name").limit(limit).offset(offset);

  return { data: data as unknown as Exercise[], total, limit, offset };
}

export async function getExercise(id: string, scopeUserId: string) {
  return db<Exercise>("exercises")
    .where({ id })
    .whereNull("archived_at")
    .andWhere((builder) => {
      builder.whereNull("owner_id").orWhere("owner_id", scopeUserId).orWhere("is_public", true);
    })
    .select(exerciseColumns())
    .first<Exercise | undefined>();
}

export async function getExerciseRaw(id: string) {
  return db<Exercise>("exercises")
    .where({ id })
    .select(exerciseColumns())
    .first<Exercise | undefined>();
}

export async function createExercise(row: Exercise) {
  const { description_en, description_de, ...rest } = row;
  void description_de;
  return db("exercises").insert({
    ...rest,
    description: description_en,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    archived_at: null,
  });
}

export async function updateExercise(id: string, updates: Partial<Exercise>) {
  const { description_en, description_de, ...rest } = updates;
  void description_de;
  const patch: Record<string, unknown> = { ...rest, updated_at: new Date().toISOString() };
  if (description_en !== undefined) {
    patch.description = description_en;
  }
  return db("exercises").where({ id }).update(patch);
}

export async function archiveExercise(id: string) {
  return db("exercises").where({ id }).update({
    archived_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  });
}

/** Whether a workout, planned or done, holds the exercise. */
export async function isExerciseUsed(id: string): Promise<boolean> {
  return Boolean(await db("session_exercises").where({ exercise_id: id }).first("id"));
}
