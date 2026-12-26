import type { Knex } from "knex";

/**
 * ADR-068, US-25.5: explicit consent to one kind of data.
 *
 * - `user_consents` is a history: withdrawing fills `withdrawn_at`, and agreeing
 *   again adds a row. The partial unique index allows one open consent per
 *   athlete, purpose and version of the text.
 * - `bio_attribute_values.is_imported` marks weights that came from a file, so a
 *   withdrawal can delete them and leave typed ones. Values recorded before this
 *   can't be told apart and count as typed.
 */
export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable("user_consents", (table) => {
    table.uuid("id").primary().defaultTo(knex.raw("gen_random_uuid()"));
    table
      .uuid("user_id")
      .notNullable()
      .references("id")
      .inTable("users")
      .onUpdate("CASCADE")
      .onDelete("CASCADE");
    table.text("purpose").notNullable();
    table.text("text_version").notNullable();
    table.timestamp("given_at", { useTz: true }).notNullable().defaultTo(knex.fn.now());
    table.timestamp("withdrawn_at", { useTz: true }).nullable();
    table.index(["user_id", "purpose"], "user_consents_user_purpose_idx");
  });
  await knex.raw(`
    ALTER TABLE user_consents
      ADD CONSTRAINT user_consents_purpose_check CHECK (purpose IN ('daily_tracking')),
      ADD CONSTRAINT user_consents_order_check CHECK (
        withdrawn_at IS NULL OR withdrawn_at >= given_at
      );
  `);
  await knex.raw(
    `CREATE UNIQUE INDEX user_consents_one_open_unique
       ON user_consents (user_id, purpose, text_version) WHERE withdrawn_at IS NULL`,
  );
  await knex.schema.alterTable("bio_attribute_values", (table) => {
    table.boolean("is_imported").notNullable().defaultTo(false);
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.alterTable("bio_attribute_values", (table) => {
    table.dropColumn("is_imported");
  });
  await knex.schema.dropTableIfExists("user_consents");
}
