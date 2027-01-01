import { v4 as uuidv4 } from "uuid";
import type { Knex } from "knex";
import { db } from "../../db/connection.js";
import { HttpError } from "../../utils/http.js";
import { insertAudit } from "../common/audit.util.js";
import { assertVisibilityAllowed } from "../users/users.age-policy.js";
import { readPlannedStructure } from "../workouts/workouts.service.js";
import type { WorkoutDetail } from "../workouts/workouts.types.js";
import {
  archiveProgram,
  findPhases,
  findProgramWorkouts,
  findSessions,
  findVariantSummaries,
  findVisibleProgramCard,
  insertProgram,
  listProgramCards,
  lockOwnWorkouts,
  PROGRAMS_TABLE,
  replaceVariants,
  updateProgram,
  type ProgramCardRow,
  type ProgramVariantSummaryRow,
} from "./programs.repository.js";
import { assertValidVariants } from "./programs.rules.js";
import type {
  CreateProgramInput,
  ProgramVariantInput,
  UpdateProgramInput,
} from "./programs.schemas.js";
import type {
  ProgramCard,
  ProgramDetail,
  ProgramList,
  ProgramListScope,
  ProgramVariantSummary,
} from "./programs.types.js";

function notFound(): HttpError {
  return new HttpError(404, "E.PROGRAM.NOT_FOUND", "PROGRAM_NOT_FOUND");
}

const toVariantSummary = (row: ProgramVariantSummaryRow): ProgramVariantSummary => ({
  id: row.id,
  name: row.name,
  weekCount: Number(row.week_count),
  sessionsPerWeek: row.sessions_per_week,
});

function toCard(
  row: ProgramCardRow,
  variants: ProgramVariantSummaryRow[],
  viewerId: string,
): ProgramCard {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    type: row.type,
    visibility: row.visibility,
    owner: {
      id: row.owner_id,
      username: row.owner_username,
      displayName: row.owner_display_name,
    },
    isOwner: row.owner_id === viewerId,
    variants: variants.filter((variant) => variant.program_id === row.id).map(toVariantSummary),
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

async function loadVisible(viewerId: string, id: string): Promise<ProgramCardRow> {
  const row = await findVisibleProgramCard(viewerId, id);
  if (!row) {
    throw notFound();
  }
  return row;
}

async function saveVariants(
  ownerId: string,
  programId: string,
  variants: ProgramVariantInput[],
  trx: Knex.Transaction,
): Promise<void> {
  const workoutIds = [
    ...new Set(
      variants.flatMap((variant) =>
        variant.weeks.flatMap((week) => week.sessions.map((session) => session.workout_id)),
      ),
    ),
  ];
  const own = await lockOwnWorkouts(ownerId, workoutIds, trx);
  const missing = workoutIds.filter((workoutId) => !own.has(workoutId));
  if (missing.length > 0) {
    throw new HttpError(
      422,
      "E.PROGRAM.WORKOUT_NOT_FOUND",
      "A program uses the athlete's own saved workouts",
      { workoutIds: missing },
    );
  }
  await replaceVariants(programId, variants, trx);
}

/** Creates a private program (US-4.7-AC01). */
export async function createProgram(
  ownerId: string,
  { variants, ...input }: CreateProgramInput,
): Promise<ProgramDetail> {
  assertValidVariants(variants);
  const id = uuidv4();
  await db.transaction(async (trx) => {
    await insertProgram(
      {
        id,
        owner_id: ownerId,
        name: input.name,
        description: input.description ?? null,
        type: input.type,
        visibility: "private",
      },
      trx,
    );
    await saveVariants(ownerId, id, variants, trx);
  });
  await insertAudit({
    actorUserId: ownerId,
    entityType: PROGRAMS_TABLE,
    action: "program.create",
    entityId: id,
    metadata: { type: input.type, variants: variants.length },
  });
  return getProgram(ownerId, id);
}

/** The athlete's own programs, or every public one, newest first (US-4.7-AC02). */
export async function listPrograms(
  viewerId: string,
  scope: ProgramListScope,
  limit: number,
  offset: number,
): Promise<ProgramList> {
  const { rows, total } = await listProgramCards(viewerId, scope, limit, offset);
  const variants = await findVariantSummaries(rows.map((row) => row.id));
  return { data: rows.map((row) => toCard(row, variants, viewerId)), total, limit, offset };
}

/** A visible program with every week and the names of its workouts (US-4.7-AC02). */
export async function getProgram(viewerId: string, id: string): Promise<ProgramDetail> {
  const row = await loadVisible(viewerId, id);
  const summaries = await findVariantSummaries([id]);
  const variantIds = summaries.map((variant) => variant.id);
  const [phases, sessions, workouts] = await Promise.all([
    findPhases(variantIds),
    findSessions(variantIds),
    findProgramWorkouts(id),
  ]);

  return {
    ...toCard(row, summaries, viewerId),
    variants: summaries.map((summary) => {
      const ownSessions = sessions.filter((session) => session.variant_id === summary.id);
      return {
        ...toVariantSummary(summary),
        phases: phases
          .filter((phase) => phase.variant_id === summary.id)
          .map(({ kind, weeks }) => ({ kind, weeks })),
        weeks: Array.from({ length: Number(summary.week_count) }, (_, index) => ({
          week: index + 1,
          sessions: ownSessions
            .filter((session) => session.week_number === index + 1)
            .map((session) => ({
              workoutId: session.template_id,
              loadFactor: Number(session.load_factor),
            })),
        })),
      };
    }),
    workouts: workouts.map((workout) => ({
      id: workout.id,
      name: workout.name,
      plannedDurationMin: workout.planned_duration_min,
    })),
  };
}

/**
 * The planned structure of one workout in a visible program. A public program shows
 * it even when the workout itself is private, but never what its owner did (ADR-081 §3).
 */
export async function getProgramWorkout(
  viewerId: string,
  id: string,
  workoutId: string,
): Promise<Pick<WorkoutDetail, "id" | "name" | "plannedDurationMin" | "exercises" | "blocks">> {
  await loadVisible(viewerId, id);
  const workout = (await findProgramWorkouts(id)).find((candidate) => candidate.id === workoutId);
  const structure =
    workout &&
    (await readPlannedStructure(workout.source_session_id, workout.owner_id, workout.created_at));
  if (!workout || !structure) {
    throw new HttpError(404, "E.WORKOUT.NOT_FOUND", "WORKOUT_NOT_FOUND");
  }
  return {
    id: workout.id,
    name: workout.name,
    plannedDurationMin: workout.planned_duration_min,
    ...structure,
  };
}

/** Changes a program of the owner; given variants replace all of them (US-4.7-AC03). */
export async function editProgram(
  ownerId: string,
  id: string,
  { variants, ...changes }: UpdateProgramInput,
): Promise<ProgramDetail> {
  if (variants) {
    assertValidVariants(variants);
  }
  await assertVisibilityAllowed(ownerId, changes.visibility);
  await db.transaction(async (trx) => {
    if ((await updateProgram(id, ownerId, changes, trx)) === 0) {
      throw notFound();
    }
    if (variants) {
      await saveVariants(ownerId, id, variants, trx);
    }
  });
  await insertAudit({
    actorUserId: ownerId,
    entityType: PROGRAMS_TABLE,
    action: "program.update",
    entityId: id,
    metadata: { ...changes, ...(variants ? { variants: variants.length } : {}) },
  });
  return getProgram(ownerId, id);
}

/** Archives a program; its workouts can be removed from the Library again (US-4.7-AC03). */
export async function removeProgram(ownerId: string, id: string): Promise<void> {
  if ((await archiveProgram(id, ownerId)) === 0) {
    throw notFound();
  }
  await insertAudit({
    actorUserId: ownerId,
    entityType: PROGRAMS_TABLE,
    action: "program.archive",
    entityId: id,
  });
}
