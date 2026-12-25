import type { Knex } from "knex";

/**
 * Saving an exercise without tags stored `{}` (an object) instead of `[]`,
 * because the driver sent the empty list as a Postgres array. Turns those rows
 * into empty lists and lets the column hold nothing but lists from now on.
 */
export async function up(knex: Knex): Promise<void> {
  await knex.raw(`UPDATE exercises SET tags = '[]'::jsonb WHERE jsonb_typeof(tags) <> 'array';`);
  await knex.raw(`
    ALTER TABLE exercises
    ADD CONSTRAINT exercises_tags_is_list_check CHECK (jsonb_typeof(tags) = 'array');
  `);
}

export async function down(knex: Knex): Promise<void> {
  await knex.raw(`ALTER TABLE exercises DROP CONSTRAINT IF EXISTS exercises_tags_is_list_check;`);
}
