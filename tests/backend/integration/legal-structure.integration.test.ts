/**
 * The structure of the legal texts, changed by a legal officer and kept by the database
 * from the draft to the published text (ADR-088, US-19.4).
 */
import crypto from "node:crypto";
import request from "supertest";
import app from "../../../apps/backend/src/app.js";
import db from "../../../apps/backend/src/db/index.js";
import {
  down,
  up,
} from "../../../apps/backend/src/db/migrations/202612310001_create_legal_draft_revisions.js";
import { seed as seedLegalPublications } from "../../../apps/backend/src/db/seeds/005_legal_publications.js";
import {
  getCookieDialog,
  getLegalDraft,
  publishLegalDocument,
  restructureLegalDraft,
  undoLegalDraftChange,
  updateLegalDraft,
} from "../../../apps/backend/src/modules/legal/legal.service.js";
import { SUPPORTED_LEGAL_LANGUAGES } from "../../../apps/backend/src/modules/legal/legal.registry.js";
import { findNode } from "../../../apps/backend/src/modules/legal/legal.structure.js";
import type { LegalStructureChange } from "../../../apps/backend/src/modules/legal/legal.structure.js";
import type { CookieDialogTexts } from "../../../apps/backend/src/modules/legal/legal.types.js";
import { loadParameters } from "../../../apps/backend/src/modules/parameters/parameters.runtime.js";
import { describeWithTestDatabase } from "../../setup/db-availability.js";
import {
  ensureRolesSeeded,
  ensureUsernameColumnExists,
  truncateAll,
} from "../../setup/test-helpers.js";
import { signInNewAthlete } from "../test-helpers/athlete-session.js";

const PUBLICATION = {
  documentType: "privacy",
  changeClass: "editorial",
  userAction: "none",
} as const;

type Content = Record<string, Record<string, unknown>>;

describeWithTestDatabase("Integration: structure of legal documents", () => {
  let officer: string;

  const reset = async () => {
    await truncateAll();
    await db("legal_document_versions").where({ source: "backoffice" }).del();
  };
  const revision = async () => (await getLegalDraft("privacy", "en")).revision;
  const arrange = async (change: LegalStructureChange) =>
    (await restructureLegalDraft("privacy", { ...change, revision: await revision() }, officer))
      .path;
  const write = async (path: string, value: string) => {
    for (const language of SUPPORTED_LEGAL_LANGUAGES) {
      const passage = { path, value: `${value} (${language})`, revision: await revision() };
      await updateLegalDraft("privacy", language, passage, officer);
    }
  };
  const publish = () => publishLegalDocument(PUBLICATION, officer);
  const reader = async (language = "en") => {
    const response = await request(app).get(`/api/v1/legal/documents/privacy?language=${language}`);
    return (response.body as { content: Content }).content;
  };

  beforeAll(ensureUsernameColumnExists);

  beforeEach(async () => {
    await reset();
    await db("parameter_versions").del();
    await loadParameters();
    await ensureRolesSeeded();
    await seedLegalPublications(db);
    await db("legal_document_versions").update({ user_action: "none" });
    officer = (await signInNewAthlete(app, "officer")).userId;
  }, 60_000);

  afterAll(async () => {
    await reset();
    await db("legal_document_versions").where({ source: "legacy_seed" }).del();
  });

  it("shows readers the parts in the order of the draft", async () => {
    await publish();
    const { section2, section3 } = await reader();
    // A label and its value belong together, so the order matters inside a section too.
    expect(Object.keys(section2).slice(0, 3)).toEqual(["title", "controller", "controllerValue"]);
    expect(Object.keys((section3.table as Content).headers)[0]).toBe("category");
  });

  it("publishes a new section in every language, once all its texts are there", async () => {
    const before = (await reader("de")).section2.title as string;
    const section = await arrange({ action: "add", path: "section1", kind: "section" });
    expect(section).toBe("section2");
    await write("section2.title", "Newsletter");
    await expect(publish()).rejects.toMatchObject({
      code: "LEGAL_TEXT_MISSING",
      details: { language: "en", path: "section2.paragraph1" },
    });
    await write("section2.paragraph1", "We send none.");
    expect(await arrange({ action: "add", path: "section2.title", kind: "list" })).toBe(
      "section2.list1",
    );
    await write("section2.list1.0", "Not even at New Year");
    await publish();

    const german = await reader("de");
    expect(Object.entries(german.section2)).toEqual([
      ["title", "2. Newsletter (de)"],
      ["list1", ["Not even at New Year (de)"]],
      ["paragraph1", "We send none. (de)"],
    ]);
    expect(german.section3.title).toBe(before.replace("2.", "3."));
    expect(Object.keys(german)).toContain("section17");
  });

  it("keeps published texts when the draft changes, and takes changes back one by one", async () => {
    await publish();
    const published = JSON.stringify(await reader());
    await arrange({ action: "remove", path: "section5" });
    await arrange({ action: "move", path: "section2", direction: "down" });
    expect(JSON.stringify(await reader())).toBe(published);
    await undoLegalDraftChange("privacy", await revision(), officer);
    await undoLegalDraftChange("privacy", await revision(), officer);
    expect((await getLegalDraft("privacy", "en")).canUndo).toBe(false);
    await publish();
    expect(JSON.stringify(await reader())).toBe(published);
  });

  it("lets one of two people win who change the same state", async () => {
    const seen = await revision();
    const results = await Promise.allSettled(
      ["section1", "section4"].map((path) =>
        restructureLegalDraft("privacy", { action: "remove", path, revision: seen }, officer),
      ),
    );
    expect(results.map(({ status }) => status).sort()).toEqual(["fulfilled", "rejected"]);
    const sections = (await getLegalDraft("privacy", "en")).nodes.filter(
      ({ kind }) => kind === "section",
    );
    expect(sections).toHaveLength(15);
  });

  it("gives texts published before this change their order back, if the checksum proves it", async () => {
    await publish();
    const published = JSON.stringify(await reader());
    const altered = crypto.createHash("sha256").update("something else").digest("hex");
    await down(db);
    await db("legal_document_snapshots")
      .where({ language: "fr" })
      .update({ content_hash: altered });
    expect(JSON.stringify(await reader())).not.toBe(published);
    const french = JSON.stringify(await reader("fr"));
    await up(db);
    expect(JSON.stringify(await reader())).toBe(published);
    expect(JSON.stringify(await reader("fr"))).toBe(french);
  });

  it("shows visitors the cookie dialog of the published policy, in their language", async () => {
    const ask = async (language: string) => {
      const response = await request(app)
        .get("/api/v1/consent/cookie-status")
        .set("Accept-Language", language);
      expect(response.status).toBe(200);
      return (response.body as { data: { hasConsent: boolean; dialog: CookieDialogTexts } }).data;
    };
    const before = await ask("de");
    expect(before).toMatchObject({
      hasConsent: false,
      dialog: { title: "Cookie-Einstellungen", actions: { rejectAll: "Alle ablehnen" } },
    });
    const path = "dialog.categories.analytics.description";
    const { revision: seen } = await getLegalDraft("cookie", "de");
    await updateLegalDraft("cookie", "de", { path, value: "Neu", revision: seen }, officer);
    expect(await ask("de")).toEqual(before);

    await publishLegalDocument(
      { documentType: "cookie", changeClass: "material", userAction: "renew_consent" },
      officer,
    );
    const { dialog } = await ask("de-AT, de;q=0.9");
    expect(dialog.categories.analytics.description).toBe("Neu");
    expect((await ask("ja")).dialog.title).toBe("Cookie Preferences");
  });

  it("moves the texts out of the translations, with their changes, and back", async () => {
    const rows = (namespace: string) => db("translations").where({ namespace });
    const at = async (path: string) =>
      findNode((await getLegalDraft("privacy", "en")).nodes, path)?.value;
    await down(db);
    const english = { namespace: "privacy", language: "en" };
    const change = async (key_path: string, value: string) => {
      // Older rows carry the document's name in front of the key.
      const keys = [key_path, key_path.replace("privacy.", "")];
      await rows("privacy").where({ language: "en" }).whereIn("key_path", keys).del();
      await db("translations").insert({ ...english, key_path, value });
    };
    await rows("cookie").where({ language: "en" }).del();
    await change("section1.title", "1. Changed before");
    await change("privacy.section1.items.0", "A changed item");
    await change("eyebrow", "Legal");
    await db("translations").insert([
      { namespace: "cookie", language: "en", key_path: "section9.title", value: "Old section" },
      { namespace: "cookie", language: "en", key_path: "actions.saveError", value: "A label" },
      { namespace: "cookie", language: "en", key_path: "title", value: "Your cookies" },
    ]);

    await up(db);
    expect(await at("section1.title")).toBe("1. Changed before");
    expect(await at("section1.items.0")).toBe("A changed item");
    expect(await rows("privacy")).toEqual([]);
    expect(await rows("terms")).toEqual([]);
    expect(await rows("cookie").where("key_path", "like", "section%")).toEqual([]);
    expect(await rows("cookie").where({ key_path: "actions.saveError" })).toHaveLength(1);
    expect(await rows("cookie").where({ key_path: "title" })).toEqual([]);
    expect((await getCookieDialog("en")).title).toBe("Your cookies");

    await write("section1.title", "Changed after");
    await down(db);
    const [title] = await rows("privacy").where({ language: "en", key_path: "section1.title" });
    expect(title.value).toBe("1. Changed after (en)");
    await up(db);
    expect(await at("section1.title")).toBe("1. Changed after (en)");
    expect((await getCookieDialog("en")).title).toBe("Your cookies");
    await rows("cookie").where({ key_path: "actions.saveError" }).del();
  });
});
