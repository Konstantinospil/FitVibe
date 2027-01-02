import type { Knex } from "knex";
import {
  importLegalTexts,
  removeLegalTranslations,
  restoreLegalTranslations,
  restorePublishedOrder,
} from "../legal-text-import.js";

/**
 * ADR-088: the database holds the only copy of the legal texts, and a legal officer
 * changes them and their structure.
 *
 * The order of the parts has to survive storage. `jsonb` sorts the keys of an object;
 * `json` keeps them.
 */
export async function up(knex: Knex): Promise<void> {
  await knex.raw(
    "ALTER TABLE legal_document_snapshots ALTER COLUMN content TYPE json USING content::json",
  );
  await restorePublishedOrder(knex);

  await knex.schema.createTable("legal_draft_revisions", (table) => {
    table.bigIncrements("id");
    table.string("document_type", 20).notNullable();
    table.json("content").notNullable();
    table.uuid("created_by").nullable().references("id").inTable("users").onDelete("SET NULL");
    table.timestamp("created_at", { useTz: true }).notNullable().defaultTo(knex.fn.now());
    table.check("document_type IN ('terms','privacy','cookie')");
    table.index(["document_type", "id"]);
  });
  await importLegalTexts(knex);
  await removeLegalTranslations(knex);
}

export async function down(knex: Knex): Promise<void> {
  await removeLegalTranslations(knex);
  await restoreLegalTranslations(knex);
  await knex.schema.dropTableIfExists("legal_draft_revisions");
  await knex.raw(
    "ALTER TABLE legal_document_snapshots ALTER COLUMN content TYPE jsonb USING content::jsonb",
  );
}
