import type { Knex } from "knex";

/**
 * Issue 366 (US-3.6): a workout copied from the feed remembers where it came
 * from, so the copy can credit the athlete who shared it.
 *
 * `source_session_id` is set only when a session is cloned from another
 * athlete's shared workout; copies of one's own sessions leave it null. The
 * copy is independent: editing it never changes the source. If the source row
 * is removed, the copy stays and loses the link.
 */
export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable("sessions", (table) => {
    table
      .uuid("source_session_id")
      .nullable()
      .references("id")
      .inTable("sessions")
      .onDelete("SET NULL")
      .onUpdate("CASCADE");
    table.index(["source_session_id"], "sessions_source_session_idx");
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.alterTable("sessions", (table) => {
    table.dropIndex(["source_session_id"], "sessions_source_session_idx");
    table.dropColumn("source_session_id");
  });
}
