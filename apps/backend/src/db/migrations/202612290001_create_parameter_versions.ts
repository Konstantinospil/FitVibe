import type { Knex } from "knex";

/**
 * ADR-080: values with a legal effect move from the code into versions that a legal
 * officer changes in the Backoffice. Values set through the governed settings before
 * stay in force, and texts already in the database quote the values by name.
 */
const MOVED_SETTINGS = [
  ["privacy.dsr_purge_delay_minutes", "account_deletion_delay_minutes"],
  ["privacy.dsr_backup_purge_days", "backup_erasure_days"],
] as const;

/** Key (with or without its document in front), what it says, and what it says instead. */
const TEXT_CHANGES: ReadonlyArray<readonly [string, string, string, string]> = [
  ["privacy", "section2.controllerValue", "FitVibe", "{{operatorName}}"],
  ["privacy", "section2.privacyInquiriesValue", "kpilpilidis@gmail.com", "{{privacyEmail}}"],
  ["privacy", "section2.dpoValue", "kpilpilidis@gmail.com", "{{dataProtectionOfficerEmail}}"],
  ["privacy", "section9.paragraph3", "privacy@fitvibe.example.com", "{{privacyEmail}}"],
  ["privacy", "section12.exerciseRights", "privacy@fitvibe.example.com", "{{privacyEmail}}"],
  ["privacy", "section13.subtitle", "13", "{{minAgeYears}}"],
  ["privacy", "section13.contact", "privacy@fitvibe.example.com", "{{privacyEmail}}"],
  ["privacy", "section16.emailValue", "kpilpilidis@gmail.com", "{{privacyEmail}}"],
  ["privacy", "section16.dpoValue", "kpilpilidis@gmail.com", "{{dataProtectionOfficerEmail}}"],
  ["terms", "section16.content", "legal@fitvibe.example.com", "{{legalEmail}}"],
  ["cookie", "section7.content", "kpilpilidis@gmail.com", "{{privacyEmail}}"],
];

async function replaceInTexts(
  knex: Knex,
  changes: ReadonlyArray<readonly [string, string, string, string]>,
): Promise<void> {
  for (const [namespace, keyPath, from, to] of changes) {
    await knex("translations")
      .where({ namespace })
      .whereIn("key_path", [keyPath, `${namespace}.${keyPath}`])
      .update({ value: knex.raw("replace(value, ?, ?)", [from, to]) });
  }
}

/**
 * The labels of the consent buttons move out of the documents: a legal officer edits the
 * documents, and the app must not download a whole document for its buttons. Their keys
 * may start with the name of the document or not.
 */
async function moveConsentLabels(knex: Knex): Promise<void> {
  await knex.raw(`
    INSERT INTO translations (namespace, key_path, language, value, created_by, updated_by)
    SELECT DISTINCT ON (label, language) 'legalConsent', label, language, value, created_by, updated_by
    FROM (
      SELECT *, namespace || '.' || regexp_replace(key_path, '^((terms|privacy)[.])\\?consent[.]', '') AS label
      FROM translations
      WHERE deleted_at IS NULL AND namespace IN ('terms', 'privacy')
        AND key_path ~ '^((terms|privacy)[.])\\?consent[.]'
    ) labels
    ORDER BY label, language, updated_at DESC
    ON CONFLICT DO NOTHING`);
  await knex("translations")
    .whereIn("namespace", ["terms", "privacy"])
    .whereRaw("key_path ~ '^((terms|privacy)[.])\\?consent[.]'")
    .del();
}

async function restoreConsentLabels(knex: Knex): Promise<void> {
  await knex("translations")
    .where({ namespace: "legalConsent" })
    .update({
      namespace: knex.raw("split_part(key_path, '.', 1)"),
      key_path: knex.raw("regexp_replace(key_path, '^[a-z]+', 'consent')"),
    });
}

export async function up(knex: Knex): Promise<void> {
  await knex("roles")
    .insert({
      code: "legal_officer",
      description: "Reviews and updates legal texts and values with a legal effect",
    })
    .onConflict("code")
    .ignore();

  await knex.schema.createTable("parameter_versions", (table) => {
    table.uuid("id").primary().defaultTo(knex.raw("gen_random_uuid()"));
    table.uuid("change_id").notNullable().index();
    table.string("parameter_key", 64).notNullable();
    table.jsonb("value").notNullable();
    table.timestamp("effective_at", { useTz: true }).notNullable();
    table.timestamp("created_at", { useTz: true }).notNullable().defaultTo(knex.fn.now());
    table.uuid("created_by").nullable().references("id").inTable("users").onDelete("SET NULL");
    table.text("reason").notNullable();
    table.timestamp("canceled_at", { useTz: true }).nullable();
    table.unique(["change_id", "parameter_key"]);
    table.index(["effective_at", "created_at"]);
  });

  // The latest committed value of each moved setting, if one was ever changed.
  for (const [setting, parameter] of MOVED_SETTINGS) {
    await knex.raw(
      `INSERT INTO parameter_versions (change_id, parameter_key, value, effective_at, created_at, created_by, reason)
       SELECT gen_random_uuid(), ?, item.new_value, revision.committed_at, revision.committed_at,
              revision.created_by, revision.reason
       FROM app_setting_revision_items item
       JOIN app_setting_revisions revision ON revision.id = item.revision_id
       WHERE item.setting_key = ? AND revision.status = 'committed'
       ORDER BY revision.revision DESC
       LIMIT 1`,
      [parameter, setting],
    );
  }

  await replaceInTexts(knex, TEXT_CHANGES);
  await moveConsentLabels(knex);
}

export async function down(knex: Knex): Promise<void> {
  await restoreConsentLabels(knex);
  await replaceInTexts(
    knex,
    TEXT_CHANGES.map(([namespace, keyPath, from, to]) => [namespace, keyPath, to, from]),
  );
  await knex.schema.dropTableIfExists("parameter_versions");
  await knex("users").where({ role_code: "legal_officer" }).update({ role_code: "athlete" });
  await knex("roles").where({ code: "legal_officer" }).del();
}
