import crypto from "node:crypto";
import type { Knex } from "knex";
import { loadAuthoringDocument } from "../../modules/legal/legal.authoring.js";
import type {
  LegalDocumentType,
  SupportedLegalLanguage,
} from "../../modules/legal/legal.registry.js";

type Snapshot = {
  id: string;
  document_type: LegalDocumentType;
  language: SupportedLegalLanguage;
  content: unknown;
  content_hash: string;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

/** `content` with its keys in the order of `template`. */
function inOrderOf(template: unknown, content: unknown): unknown {
  if (Array.isArray(content)) {
    const items: unknown[] = Array.isArray(template) ? template : [];
    return content.map((item, index) => inOrderOf(items[index], item));
  }
  if (!isRecord(content)) {
    return content;
  }
  const order = isRecord(template) ? template : {};
  const keys = [...new Set([...Object.keys(order), ...Object.keys(content)])];
  return Object.fromEntries(
    keys.filter((key) => key in content).map((key) => [key, inOrderOf(order[key], content[key])]),
  );
}

/**
 * ADR-086: a legal officer changes the structure of the legal texts, so their order has
 * to survive storage. `jsonb` sorts the keys of an object; `json` keeps them.
 *
 * Texts that are already published lost their order. They get it back where the checksum
 * taken at publication proves that the result is what was published.
 */
export async function up(knex: Knex): Promise<void> {
  await knex.raw(
    "ALTER TABLE legal_document_snapshots ALTER COLUMN content TYPE json USING content::json",
  );
  const snapshots = await knex<Snapshot>("legal_document_snapshots as s")
    .join("legal_document_versions as v", "v.id", "s.version_id")
    .select<Snapshot[]>("s.id", "v.document_type", "s.language", "s.content", "s.content_hash");
  for (const { id, document_type, language, content, content_hash } of snapshots) {
    const ordered = JSON.stringify(
      inOrderOf(loadAuthoringDocument(document_type, language), content),
    );
    if (crypto.createHash("sha256").update(ordered).digest("hex") === content_hash) {
      await knex("legal_document_snapshots").where({ id }).update({ content: ordered });
    }
  }

  await knex.schema.createTable("legal_draft_revisions", (table) => {
    table.bigIncrements("id");
    table.string("document_type", 20).notNullable();
    table.json("content").notNullable();
    table.uuid("created_by").nullable().references("id").inTable("users").onDelete("SET NULL");
    table.timestamp("created_at", { useTz: true }).notNullable().defaultTo(knex.fn.now());
    table.check("document_type IN ('terms','privacy','cookie')");
    table.index(["document_type", "id"]);
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists("legal_draft_revisions");
  await knex.raw(
    "ALTER TABLE legal_document_snapshots ALTER COLUMN content TYPE jsonb USING content::jsonb",
  );
}
