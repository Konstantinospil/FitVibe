import type { Knex } from "knex";

/**
 * FR-018, ADR-065: the daily Journal and the fasting tracker.
 *
 * - A Journal day is a date the athlete's device names, not a point in time, so
 *   an entry never moves when they travel. One entry per athlete and day.
 * - A fast is an interval of its own, apart from sessions and intake. The
 *   partial unique index allows one running fast per athlete, also when two
 *   requests arrive together. `reminder_sent_at` makes the 24-hour reminder one
 *   email per fast.
 */
export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable("journal_entries", (table) => {
    table.uuid("id").primary().defaultTo(knex.raw("gen_random_uuid()"));
    table
      .uuid("user_id")
      .notNullable()
      .references("id")
      .inTable("users")
      .onUpdate("CASCADE")
      .onDelete("CASCADE");
    table.date("entry_date").notNullable();
    table.smallint("mood").nullable();
    table.smallint("stress").nullable();
    table.smallint("sleep_quality").nullable();
    table.timestamp("created_at", { useTz: true }).notNullable().defaultTo(knex.fn.now());
    table.timestamp("updated_at", { useTz: true }).notNullable().defaultTo(knex.fn.now());
    table.unique(["user_id", "entry_date"], { indexName: "journal_entries_user_date_unique" });
  });
  await knex.raw(`
    ALTER TABLE journal_entries
      ADD CONSTRAINT journal_entries_scales_check CHECK (
        (mood IS NULL OR mood BETWEEN 1 AND 5)
        AND (stress IS NULL OR stress BETWEEN 1 AND 5)
        AND (sleep_quality IS NULL OR sleep_quality BETWEEN 1 AND 5)
      ),
      ADD CONSTRAINT journal_entries_not_empty_check CHECK (
        num_nonnulls(mood, stress, sleep_quality) > 0
      );
  `);

  await knex.schema.createTable("fasts", (table) => {
    table.uuid("id").primary().defaultTo(knex.raw("gen_random_uuid()"));
    table
      .uuid("user_id")
      .notNullable()
      .references("id")
      .inTable("users")
      .onUpdate("CASCADE")
      .onDelete("CASCADE");
    table.timestamp("started_at", { useTz: true }).notNullable();
    table.timestamp("ended_at", { useTz: true }).nullable();
    table.timestamp("reminder_sent_at", { useTz: true }).nullable();
    table.timestamp("created_at", { useTz: true }).notNullable().defaultTo(knex.fn.now());
    table.timestamp("updated_at", { useTz: true }).notNullable().defaultTo(knex.fn.now());
    table.index(["user_id", "started_at"], "fasts_user_started_idx");
  });
  await knex.raw(
    `ALTER TABLE fasts ADD CONSTRAINT fasts_order_check
       CHECK (ended_at IS NULL OR ended_at > started_at)`,
  );
  await knex.raw(
    `CREATE UNIQUE INDEX fasts_one_running_unique ON fasts (user_id) WHERE ended_at IS NULL`,
  );
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists("fasts");
  await knex.schema.dropTableIfExists("journal_entries");
}
