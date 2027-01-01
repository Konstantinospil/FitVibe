import type { Knex } from "knex";
import { v4 as uuidv4 } from "uuid";
import { db } from "../../db/connection.js";
import {
  whereActiveAccount,
  whereAdultAccount,
  whereNoBlockBetween,
} from "../common/visibility.query.js";
import { WORKOUT_TEMPLATES_TABLE } from "../workouts/workouts.repository.js";
import type {
  WorkoutCopyRow,
  WorkoutTemplateRow,
  WorkoutVisibility,
} from "../workouts/workouts.types.js";
import type { ProgramVariantInput } from "./programs.schemas.js";
import type {
  ProgramListScope,
  ProgramPhaseRow,
  ProgramRow,
  ProgramSessionRow,
  ProgramVariantRow,
} from "./programs.types.js";

export const PROGRAMS_TABLE = "programs";
export const PROGRAM_VARIANTS_TABLE = "program_variants";
export const PROGRAM_PHASES_TABLE = "program_phases";
export const PROGRAM_SESSIONS_TABLE = "program_sessions";

/** A program joined with its owner's names. */
export interface ProgramCardRow extends ProgramRow {
  owner_username: string;
  owner_display_name: string;
}

/** A workout in a program: the owner's own, or a copy of another one (ADR-086). */
export type ProgramWorkoutRow = (WorkoutTemplateRow | WorkoutCopyRow) & {
  planned_duration_min: number;
  /** Who made the original of a copy; null for the owner's own and for global ones. */
  creator_name: string | null;
};

export interface ProgramVariantSummaryRow extends ProgramVariantRow {
  week_count: string | number;
}

export async function insertProgram(
  row: Pick<ProgramRow, "id" | "owner_id" | "name" | "description" | "type" | "visibility">,
  trx: Knex.Transaction,
): Promise<void> {
  await trx(PROGRAMS_TABLE).insert(row);
}

/**
 * Applies changes to an active program of the owner; 0 when there is none. The row
 * stays locked until the transaction ends, so two edits can't mix their variants.
 */
export async function updateProgram(
  id: string,
  ownerId: string,
  changes: { name?: string; description?: string | null; visibility?: WorkoutVisibility },
  trx: Knex.Transaction,
): Promise<number> {
  return trx(PROGRAMS_TABLE)
    .where({ id, owner_id: ownerId })
    .whereNull("archived_at")
    .update({ ...changes, updated_at: new Date().toISOString() });
}

export async function archiveProgram(id: string, ownerId: string): Promise<number> {
  const timestamp = new Date().toISOString();
  return db(PROGRAMS_TABLE)
    .where({ id, owner_id: ownerId })
    .whereNull("archived_at")
    .update({ archived_at: timestamp, updated_at: timestamp });
}

/**
 * Which of these are the owner's active workouts. They stay locked until the
 * transaction ends, so none can be archived before the program that uses it is saved.
 */
export async function lockOwnWorkouts(
  ownerId: string,
  workoutIds: string[],
  trx: Knex.Transaction,
): Promise<Set<string>> {
  const rows = await trx<WorkoutTemplateRow>(WORKOUT_TEMPLATES_TABLE)
    .whereIn("id", workoutIds)
    .where({ owner_id: ownerId })
    .whereNull("archived_at")
    .orderBy("id")
    .forShare()
    .select("id");
  return new Set(rows.map((row) => row.id));
}

/** Which of these workouts belong to the owner, copies in their programs included. */
export async function findOwnWorkoutIds(
  ownerId: string,
  workoutIds: string[],
): Promise<Set<string>> {
  const rows = await db<WorkoutTemplateRow>(WORKOUT_TEMPLATES_TABLE)
    .whereIn("id", workoutIds)
    .where({ owner_id: ownerId })
    .select("id");
  return new Set(rows.map((row) => row.id));
}

export async function insertWorkoutCopies(
  copies: WorkoutCopyRow[],
  trx: Knex.Transaction,
): Promise<void> {
  if (copies.length > 0) {
    await trx(WORKOUT_TEMPLATES_TABLE).insert(copies);
  }
}

/** Deletes the owner's copies that no program uses any more (ADR-086). */
export async function deleteUnusedWorkoutCopies(
  ownerId: string,
  trx: Knex.Transaction,
): Promise<void> {
  await trx(`${WORKOUT_TEMPLATES_TABLE} as w`)
    .where("w.owner_id", ownerId)
    .whereNull("w.source_session_id")
    .whereNotExists(
      trx(`${PROGRAM_SESSIONS_TABLE} as ps`).whereRaw("ps.template_id = w.id").select("ps.id"),
    )
    .del();
}

/** Replaces every variant of a program with its phases and sessions. */
export async function replaceVariants(
  programId: string,
  variants: ProgramVariantInput[],
  trx: Knex.Transaction,
): Promise<void> {
  const withIds = variants.map((variant) => ({ id: uuidv4(), ...variant }));

  await trx(PROGRAM_VARIANTS_TABLE).where({ program_id: programId }).del();
  await trx(PROGRAM_VARIANTS_TABLE).insert(
    withIds.map(({ id, name, sessions_per_week }, index) => ({
      id,
      program_id: programId,
      name,
      sessions_per_week,
      order_index: index + 1,
    })),
  );
  await trx(PROGRAM_PHASES_TABLE).insert(
    withIds.flatMap(({ id, phases }) =>
      phases.map(({ kind, weeks }, index) => ({
        variant_id: id,
        kind,
        weeks,
        order_index: index + 1,
      })),
    ),
  );
  await trx(PROGRAM_SESSIONS_TABLE).insert(
    withIds.flatMap(({ id, weeks }) =>
      weeks.flatMap(({ sessions }, week) =>
        sessions.map(({ workout_id, load_factor }, index) => ({
          variant_id: id,
          week_number: week + 1,
          order_index: index + 1,
          template_id: workout_id,
          load_factor,
        })),
      ),
    ),
  );
}

/**
 * Active programs the viewer may see: their own, and public ones by active adult
 * accounts with no block either way (ADR-081 §3, FR-017).
 */
function cardQuery(viewerId: string): Knex.QueryBuilder {
  return db(`${PROGRAMS_TABLE} as g`)
    .join("users as u", "u.id", "g.owner_id")
    .join("profiles as p", "p.user_id", "g.owner_id")
    .whereNull("g.archived_at")
    .where((visible) => {
      visible.where("g.owner_id", viewerId).orWhere((other) => {
        other.where("g.visibility", "public");
        whereActiveAccount(other, "u");
        whereAdultAccount(other, "p");
        whereNoBlockBetween(other, viewerId, "g.owner_id");
      });
    });
}

const CARD_COLUMNS = [
  "g.*",
  "p.alias as owner_username",
  "u.display_name as owner_display_name",
] as const;

export async function listProgramCards(
  viewerId: string,
  scope: ProgramListScope,
  limit: number,
  offset: number,
): Promise<{ rows: ProgramCardRow[]; total: number }> {
  const scoped = cardQuery(viewerId);
  if (scope === "mine") {
    scoped.where("g.owner_id", viewerId);
  } else {
    scoped.where("g.visibility", "public");
  }

  const [rows, countRow] = await Promise.all([
    scoped
      .clone()
      .select(CARD_COLUMNS)
      .orderBy("g.created_at", "desc")
      .orderBy("g.id", "asc")
      .limit(limit)
      .offset(offset) as Promise<ProgramCardRow[]>,
    scoped.clone().count<{ count: string }[]>({ count: "g.id" }).first(),
  ]);
  return { rows, total: Number(countRow?.count ?? 0) };
}

/** One program's card if the viewer may see it; `undefined` otherwise. */
export async function findVisibleProgramCard(
  viewerId: string,
  id: string,
): Promise<ProgramCardRow | undefined> {
  return (await cardQuery(viewerId).where("g.id", id).select(CARD_COLUMNS).first()) as
    ProgramCardRow | undefined;
}

/** The variants of these programs with their number of weeks, in order. */
export async function findVariantSummaries(
  programIds: string[],
): Promise<ProgramVariantSummaryRow[]> {
  return (await db(`${PROGRAM_VARIANTS_TABLE} as v`)
    .join(`${PROGRAM_PHASES_TABLE} as ph`, "ph.variant_id", "v.id")
    .whereIn("v.program_id", programIds)
    .groupBy("v.id")
    .orderBy("v.order_index")
    .select("v.*")
    .sum({ week_count: "ph.weeks" })) as ProgramVariantSummaryRow[];
}

export async function findPhases(variantIds: string[]): Promise<ProgramPhaseRow[]> {
  return db<ProgramPhaseRow>(PROGRAM_PHASES_TABLE)
    .whereIn("variant_id", variantIds)
    .orderBy("order_index");
}

export async function findSessions(variantIds: string[]): Promise<ProgramSessionRow[]> {
  return db<ProgramSessionRow>(PROGRAM_SESSIONS_TABLE)
    .whereIn("variant_id", variantIds)
    .orderBy(["week_number", "order_index"]);
}

/** The workouts a program's sessions point to, by name. */
export async function findProgramWorkouts(programId: string): Promise<ProgramWorkoutRow[]> {
  return (await db(`${WORKOUT_TEMPLATES_TABLE} as w`)
    .leftJoin("sessions as s", "s.id", "w.source_session_id")
    .leftJoin(`${WORKOUT_TEMPLATES_TABLE} as original`, "original.id", "w.copied_from_id")
    .leftJoin("users as creator", "creator.id", "original.owner_id")
    .whereIn(
      "w.id",
      db(`${PROGRAM_SESSIONS_TABLE} as ps`)
        .join(`${PROGRAM_VARIANTS_TABLE} as v`, "v.id", "ps.variant_id")
        .where("v.program_id", programId)
        .select("ps.template_id"),
    )
    .orderBy("w.name")
    .select(
      "w.*",
      "creator.display_name as creator_name",
      db.raw("COALESCE(w.planned_duration_min, s.planned_duration_min) AS planned_duration_min"),
    )) as ProgramWorkoutRow[];
}
