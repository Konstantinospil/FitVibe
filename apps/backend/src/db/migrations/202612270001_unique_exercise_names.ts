import type { Knex } from "knex";

/**
 * US-2.1-AC05, ADR-009 (amended), ADR-072: one owner can't have two exercises
 * with the same name, ignoring case and surrounding spaces. Global exercises
 * (`owner_id IS NULL`) count as one owner. Archived exercises don't count, so
 * their names can be used again. Mirrors `ensureNameUnique` in
 * modules/exercises/exercise.service.ts.
 *
 * Names stored twice before this are resolved first: the oldest exercise keeps
 * its name and the others get a number, as in "Squat (2)". Nothing is archived or
 * merged, so every exercise stays usable, and recorded workouts keep the name
 * they were saved with (`session_exercises.exercise_name`). Each rename is
 * reported in `audit_log`.
 */
const NAME_LENGTH = 255;

interface DuplicateRow {
  id: string;
  owner_id: string | null;
  name: string;
}

export async function up(knex: Knex): Promise<void> {
  await knex.raw("LOCK TABLE exercises IN SHARE ROW EXCLUSIVE MODE");

  const { rows: duplicates } = await knex.raw<{ rows: DuplicateRow[] }>(`
    SELECT id, owner_id, name
    FROM (
      SELECT id, owner_id, name, created_at,
        row_number() OVER (
          PARTITION BY owner_id, lower(btrim(name)) ORDER BY created_at, id
        ) AS position
      FROM exercises
      WHERE archived_at IS NULL
    ) AS ranked
    WHERE position > 1
    ORDER BY created_at, id
  `);

  for (const { id, owner_id: ownerId, name } of duplicates) {
    const newName = await freeName(knex, ownerId, name.trim());
    await knex("exercises").where({ id }).update({ name: newName, updated_at: knex.fn.now() });
    await knex("audit_log").insert({
      entity_type: "exercises",
      entity_id: id,
      action: "rename_duplicate",
      metadata: JSON.stringify({ from: name, to: newName }),
    });
  }

  await knex.raw(`
    CREATE UNIQUE INDEX exercises_owner_name_active_unique
    ON exercises (owner_id, lower(btrim(name))) NULLS NOT DISTINCT
    WHERE archived_at IS NULL
  `);
}

/** The first of "name (2)", "name (3)" … that the owner doesn't use yet. */
async function freeName(knex: Knex, ownerId: string | null, name: string): Promise<string> {
  for (let number = 2; ; number += 1) {
    const suffix = ` (${number})`;
    const candidate = `${name.slice(0, NAME_LENGTH - suffix.length).trimEnd()}${suffix}`;
    const taken = await knex<DuplicateRow & { archived_at: string | null }>("exercises")
      .where({ owner_id: ownerId })
      .whereNull("archived_at")
      .whereRaw("lower(btrim(name)) = lower(?)", [candidate])
      .first("id");
    if (!taken) {
      return candidate;
    }
  }
}

/** Renamed exercises keep their new names; the old ones are in `audit_log`. */
export async function down(knex: Knex): Promise<void> {
  await knex.raw("DROP INDEX IF EXISTS exercises_owner_name_active_unique");
}
