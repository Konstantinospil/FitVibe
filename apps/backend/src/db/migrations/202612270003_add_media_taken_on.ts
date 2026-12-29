import type { Knex } from "knex";

/**
 * ADR-071: a progress photo belongs to a day, like a weight entered in the
 * Journal. Other images (avatars, workout photos) leave the day empty.
 * Photos uploaded before get the day of their upload.
 */
export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable("media", (table) => {
    table.date("taken_on").nullable();
  });
  await knex("media")
    .where({ target_type: "body_progress" })
    .update({ taken_on: knex.raw("(created_at AT TIME ZONE 'UTC')::date") });
  await knex.raw(`
    ALTER TABLE media ADD CONSTRAINT media_progress_photo_day_check
      CHECK (target_type <> 'body_progress' OR taken_on IS NOT NULL)
  `);
  await knex.raw(`
    CREATE INDEX media_progress_photo_day_idx ON media (owner_id, taken_on DESC, created_at DESC)
    WHERE target_type = 'body_progress'
  `);
}

export async function down(knex: Knex): Promise<void> {
  await knex.raw("DROP INDEX IF EXISTS media_progress_photo_day_idx");
  await knex.raw("ALTER TABLE media DROP CONSTRAINT IF EXISTS media_progress_photo_day_check");
  await knex.schema.alterTable("media", (table) => {
    table.dropColumn("taken_on");
  });
}
