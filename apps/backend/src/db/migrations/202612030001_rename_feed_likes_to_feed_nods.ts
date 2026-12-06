import type { Knex } from "knex";

/**
 * ADR-053: a nod rewards an athlete's shared performance, and the existing feed
 * likes already store exactly that (one row per athlete per feed item, kept when
 * sharing stops). The table is renamed and its rows are kept as nods.
 *
 * The monthly Billboard counts nods given in a calendar month, so `created_at`
 * gets its own index.
 */
export async function up(knex: Knex): Promise<void> {
  await knex.schema.renameTable("feed_likes", "feed_nods");
  await knex.raw("ALTER TABLE feed_nods RENAME CONSTRAINT feed_likes_pkey TO feed_nods_pkey");
  await knex.raw(
    "ALTER TABLE feed_nods RENAME CONSTRAINT feed_likes_feed_item_id_foreign TO feed_nods_feed_item_id_foreign",
  );
  await knex.raw(
    "ALTER TABLE feed_nods RENAME CONSTRAINT feed_likes_user_id_foreign TO feed_nods_user_id_foreign",
  );
  await knex.raw("ALTER INDEX idx_feed_likes_item RENAME TO idx_feed_nods_item");
  await knex.schema.alterTable("feed_nods", (table) => {
    table.index(["created_at"], "idx_feed_nods_created_at");
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.alterTable("feed_nods", (table) => {
    table.dropIndex(["created_at"], "idx_feed_nods_created_at");
  });
  await knex.raw("ALTER INDEX idx_feed_nods_item RENAME TO idx_feed_likes_item");
  await knex.raw(
    "ALTER TABLE feed_nods RENAME CONSTRAINT feed_nods_user_id_foreign TO feed_likes_user_id_foreign",
  );
  await knex.raw(
    "ALTER TABLE feed_nods RENAME CONSTRAINT feed_nods_feed_item_id_foreign TO feed_likes_feed_item_id_foreign",
  );
  await knex.raw("ALTER TABLE feed_nods RENAME CONSTRAINT feed_nods_pkey TO feed_likes_pkey");
  await knex.schema.renameTable("feed_nods", "feed_likes");
}
