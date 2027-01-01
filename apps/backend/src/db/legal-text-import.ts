import crypto from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";
import type { Knex } from "knex";

/**
 * Moves the text of the legal documents into the database, once (ADR-088). Migration
 * 202612310001 runs this; nothing else in the app may read `fixtures/legal-texts`. From
 * then on the legal officer's drafts are the only source of the text.
 */
type Json = Record<string, unknown>;
type DocumentType = (typeof DOCUMENT_TYPES)[number];
type Passage = { language: string; key_path: string; value: string };

const DOCUMENT_TYPES = ["terms", "privacy", "cookie"] as const;
const IMPORT_DIRECTORY = path.join(__dirname, "fixtures", "legal-texts");
/** What readers see. The other keys were labels of the app in the same file. */
const DOCUMENT_KEY = /^(title|intro\d*|section\d+)$/;
/** Shown with versions from before the snapshots (ADR-032), which have no text of their own. */
const DATE_KEY = "effectiveDateValue";
/** The texts of the cookie dialog, which shared a namespace with the cookie policy. */
const DIALOG_KEY =
  /^(title|intro|categories\..+|actions\.(acceptAll|rejectAll|savePreferences|closeReject))$/;
/** Names of links and an error message: texts of the app, which stay translations. */
const COOKIE_LABEL =
  "^(cookie\\.)?(actions\\.(saveError|managePreferences)|policy\\.(title|link))$";

const isRecord = (value: unknown): value is Json =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

const readImport = (documentType: DocumentType) =>
  JSON.parse(
    fs.readFileSync(path.join(IMPORT_DIRECTORY, `${documentType}.json`), "utf8"),
  ) as Record<string, Json>;

function setPassage(target: Json, keys: string[], value: string): void {
  let current = target;
  for (const key of keys.slice(0, -1)) {
    // A list is addressed by position, for example `items.0`.
    if (!current[key] || typeof current[key] !== "object") {
      current[key] = {};
    }
    current = current[key] as Json;
  }
  current[keys[keys.length - 1]] = value;
}

function listPassages(value: unknown, keys: string[] = []): Array<[string, string]> {
  if (typeof value === "string") {
    return [[keys.join("."), value]];
  }
  return value && typeof value === "object"
    ? Object.entries(value).flatMap(([key, item]) => listPassages(item, [...keys, key]))
    : [];
}

function dialogOf(text: Json): Json {
  const dialog: Json = {};
  for (const [key, value] of listPassages(text).filter(([path]) => DIALOG_KEY.test(path))) {
    setPassage(dialog, key.split("."), value);
  }
  return dialog;
}

/** Saves the text that each draft has now, with the changes made in the Backoffice. */
export async function importLegalTexts(knex: Knex): Promise<void> {
  for (const documentType of DOCUMENT_TYPES) {
    if (await knex("legal_draft_revisions").where({ document_type: documentType }).first("id")) {
      continue;
    }
    const texts = readImport(documentType);
    const changes = await knex<Passage>("translations")
      .where("namespace", documentType)
      .whereIn("language", Object.keys(texts))
      .whereNull("deleted_at")
      .orderBy("key_path")
      .select("language", "key_path", "value");
    for (const { language, key_path, value } of changes) {
      const keys = key_path.replace(`${documentType}.`, "").split(".").filter(Boolean);
      if (keys.length > 0) {
        setPassage(texts[language], keys, value);
      }
    }
    const content = Object.fromEntries(
      Object.entries(texts).map(([language, text]) => [
        language,
        {
          ...Object.fromEntries(
            Object.entries(text).filter(([key]) => DOCUMENT_KEY.test(key) || key === DATE_KEY),
          ),
          ...(documentType === "cookie" ? { dialog: dialogOf(text) } : {}),
        },
      ]),
    );
    await knex("legal_draft_revisions").insert({ document_type: documentType, content });
  }
}

/** Takes the legal documents and the cookie dialog off the Translations page. */
export async function removeLegalTranslations(knex: Knex): Promise<void> {
  await knex("translations").whereIn("namespace", ["terms", "privacy"]).del();
  await knex("translations")
    .where({ namespace: "cookie" })
    .whereRaw("key_path !~ ?", [COOKIE_LABEL])
    .del();
}

/** The policy and its dialog in one file again, where they had one title and introduction. */
function sharedTexts({ dialog, ...policy }: Json): Json {
  return isRecord(dialog) ? { ...policy, ...dialog } : policy;
}

/** Puts the current drafts back where the app read them before the import. */
export async function restoreLegalTranslations(knex: Knex): Promise<void> {
  const drafts = await knex("legal_draft_revisions")
    .distinctOn("document_type")
    .orderBy([{ column: "document_type" }, { column: "id", order: "desc" }])
    .select<Array<{ document_type: DocumentType; content: Record<string, Json> }>>(
      "document_type",
      "content",
    );
  const rows = drafts.flatMap(({ document_type, content }) =>
    Object.entries(content).flatMap(([language, text]) =>
      listPassages(document_type === "cookie" ? sharedTexts(text) : text).map(
        ([key_path, value]) => ({ namespace: document_type, language, key_path, value }),
      ),
    ),
  );
  if (rows.length > 0) {
    await knex.batchInsert("translations", rows);
  }
}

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

/** Gives published texts their order back where the checksum of the publication proves it. */
export async function restorePublishedOrder(knex: Knex): Promise<void> {
  const snapshots = await knex("legal_document_snapshots as s")
    .join("legal_document_versions as v", "v.id", "s.version_id")
    .select<
      Array<{
        id: string;
        document_type: DocumentType;
        language: string;
        content: unknown;
        content_hash: string;
      }>
    >("s.id", "v.document_type", "s.language", "s.content", "s.content_hash");
  for (const { id, document_type, language, content, content_hash } of snapshots) {
    const ordered = JSON.stringify(inOrderOf(readImport(document_type)[language], content));
    if (crypto.createHash("sha256").update(ordered).digest("hex") === content_hash) {
      await knex("legal_document_snapshots").where({ id }).update({ content: ordered });
    }
  }
}
