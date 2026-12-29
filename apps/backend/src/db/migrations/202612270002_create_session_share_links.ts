import type { Knex } from "knex";

/**
 * ADR-071, ADR-010: a link that lets signed-in athletes open one completed
 * workout until its owner revokes it.
 *
 * - One workout per link and one open link per workout (partial unique index).
 * - Revoking fills `revoked_at`, so a revoked token can never work again.
 * - The token is stored as it is, because its owner can copy the link again
 *   later. It opens nothing that this database doesn't hold itself.
 */
export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable("session_share_links", (table) => {
    table.uuid("id").primary().defaultTo(knex.raw("gen_random_uuid()"));
    table
      .uuid("session_id")
      .notNullable()
      .references("id")
      .inTable("sessions")
      .onUpdate("CASCADE")
      .onDelete("CASCADE");
    table
      .uuid("owner_id")
      .notNullable()
      .references("id")
      .inTable("users")
      .onUpdate("CASCADE")
      .onDelete("CASCADE");
    table.text("token").notNullable().unique({ indexName: "session_share_links_token_unique" });
    table.timestamp("created_at", { useTz: true }).notNullable().defaultTo(knex.fn.now());
    table.timestamp("revoked_at", { useTz: true }).nullable();
    table.index(["owner_id", "created_at"], "session_share_links_owner_idx");
  });
  await knex.raw(`
    ALTER TABLE session_share_links ADD CONSTRAINT session_share_links_order_check
      CHECK (revoked_at IS NULL OR revoked_at >= created_at)
  `);
  await knex.raw(`
    CREATE UNIQUE INDEX session_share_links_one_open_unique
    ON session_share_links (session_id) WHERE revoked_at IS NULL
  `);
  // "Link-only" is no longer a default: a link belongs to one workout. It never
  // opened anything, so private is what these athletes have had all along.
  await knex("users")
    .where({ default_visibility: "link" })
    .update({ default_visibility: "private" });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists("session_share_links");
}
