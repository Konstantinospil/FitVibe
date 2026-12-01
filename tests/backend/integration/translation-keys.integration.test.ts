import { it, expect, beforeEach, afterAll } from "@jest/globals";
import request from "supertest";
import app from "../../../apps/backend/src/app.js";
import db from "../../../apps/backend/src/db/index.js";
import { listTranslationKeys } from "../../../apps/backend/src/modules/translations/translations.repository.js";
import { describeWithTestDatabase } from "../../setup/db-availability.js";

const ROWS: Array<[namespace: string, keyPath: string, language: string, value: string]> = [
  ["common", "actions.save", "en", "Save"],
  ["common", "actions.save", "de", "Speichern"],
  ["common", "actions.cancel", "en", "Cancel"],
  ["common", "actions.cancel", "de", "Abbrechen"],
  ["common", "greeting", "en", "Hello"],
  ["auth", "login.title", "de", "Anmelden"],
  ["auth", "login.title", "en", "Sign in"],
];

const ALL = { limit: 50, offset: 0 };

async function seed(): Promise<void> {
  await db("translations").insert(
    ROWS.map(([namespace, key_path, language, value]) => ({
      namespace,
      key_path,
      language,
      value,
    })),
  );
}

describeWithTestDatabase("Integration: translation keys page (ADR-047)", () => {
  beforeEach(async () => {
    await db("translations").del();
    await seed();
  });

  afterAll(async () => {
    await db("translations").del();
  });

  it("groups active rows by key, sorted by namespace then key path", async () => {
    const result = await listTranslationKeys({}, ALL);

    expect(result.total).toBe(4);
    expect(result.keys.map((key) => `${key.namespace}.${key.key_path}`)).toEqual([
      "auth.login.title",
      "common.actions.cancel",
      "common.actions.save",
      "common.greeting",
    ]);
    expect(result.keys[0].translations.map((row) => row.language)).toEqual(["de", "en"]);
  });

  it("pages by key, not by row, and keeps the full total", async () => {
    const first = await listTranslationKeys({}, { limit: 2, offset: 0 });
    const second = await listTranslationKeys({}, { limit: 2, offset: 2 });

    expect(first.total).toBe(4);
    expect(second.total).toBe(4);
    expect(first.keys.map((key) => key.key_path)).toEqual(["login.title", "actions.cancel"]);
    expect(second.keys.map((key) => key.key_path)).toEqual(["actions.save", "greeting"]);
    // Every key keeps all of its languages, even when rows would cross a row-based page edge.
    expect(first.keys.every((key) => key.translations.length === 2)).toBe(true);
  });

  it("matches a search on any value and returns the key's other languages too", async () => {
    const result = await listTranslationKeys({ search: "speich" }, ALL);

    expect(result.total).toBe(1);
    expect(result.keys[0].key_path).toBe("actions.save");
    expect(result.keys[0].translations.map((row) => row.value)).toEqual(["Speichern", "Save"]);
  });

  it("filters by namespace and key path", async () => {
    const byNamespace = await listTranslationKeys({ namespace: "auth" }, ALL);
    const byKeyPath = await listTranslationKeys({ keyPath: "actions" }, ALL);

    expect(byNamespace.keys.map((key) => key.key_path)).toEqual(["login.title"]);
    expect(byKeyPath.keys.map((key) => key.key_path)).toEqual(["actions.cancel", "actions.save"]);
  });

  it("keeps keys with an active row in the chosen language", async () => {
    await db("translations")
      .where({ namespace: "common", key_path: "actions.cancel", language: "de" })
      .update({ deleted_at: db.fn.now() });

    const result = await listTranslationKeys({ language: "de" }, ALL);

    expect(result.keys.map((key) => key.key_path)).toEqual(["login.title", "actions.save"]);
  });

  it("finds keys missing a language that other keys use, ignoring deleted rows", async () => {
    await db("translations")
      .where({ namespace: "common", key_path: "actions.cancel", language: "de" })
      .update({ deleted_at: db.fn.now() });

    const result = await listTranslationKeys({ incompleteOnly: true }, ALL);

    expect(result.keys.map((key) => key.key_path)).toEqual(["actions.cancel", "greeting"]);
    expect(result.keys[0].translations.map((row) => row.language)).toEqual(["en"]);
  });

  it("combines filters and returns an empty page past the end", async () => {
    const combined = await listTranslationKeys(
      { namespace: "common", incompleteOnly: true, search: "hel" },
      ALL,
    );
    const pastEnd = await listTranslationKeys({}, { limit: 2, offset: 10 });

    expect(combined.keys.map((key) => key.key_path)).toEqual(["greeting"]);
    expect(pastEnd).toEqual({ keys: [], total: 4 });
  });

  it("refuses the keys page without a token instead of reading 'keys' as a language", async () => {
    const response = await request(app).get("/api/v1/translations/keys");

    expect(response.status).toBe(401);
  });
});
