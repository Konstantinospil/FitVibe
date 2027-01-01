import type { Request, Response } from "express";
import {
  getCurrentLegalDocument,
  getLegalDraft,
  getUnpublishedChanges,
  publishLegalDocument,
  restructureLegalDraft,
  undoLegalDraftChange,
  updateLegalDraft,
} from "../../../../apps/backend/src/modules/legal/legal.service.js";
import * as repository from "../../../../apps/backend/src/modules/legal/legal.repository.js";
import {
  getLegalDraftHandler,
  restructureLegalDraftHandler,
  undoLegalDraftHandler,
  updateLegalDraftHandler,
} from "../../../../apps/backend/src/modules/legal/legal.controller.js";
import { findNode } from "../../../../apps/backend/src/modules/legal/legal.structure.js";
import type { SupportedLegalLanguage } from "../../../../apps/backend/src/modules/legal/legal.registry.js";
import { putInValues } from "../../../../apps/backend/src/modules/legal/legal.texts.js";
import { defaultParameterValues } from "../../../../apps/backend/src/modules/parameters/parameters.registry.js";
import { startingLegalTexts } from "../../test-helpers/legal-texts.js";
import type { LegalDraftRevisionRow } from "../../../../apps/backend/src/modules/legal/legal.types.js";
import { insertAudit } from "../../../../apps/backend/src/modules/common/audit.util.js";

jest.mock("../../../../apps/backend/src/modules/legal/legal.repository.js");
jest.mock("../../../../apps/backend/src/modules/common/audit.util.js", () => ({
  insertAudit: jest.fn(),
}));

const mocked = jest.mocked(repository);
/** The id of the text that the database starts with. */
const START = 5;
const AGE_RULE = "section1.items.0";
const PUBLICATION = {
  documentType: "terms",
  changeClass: "editorial",
  userAction: "none",
} as const;

describe("drafts of legal texts", () => {
  let revisions: LegalDraftRevisionRow[];

  beforeEach(() => {
    jest.clearAllMocks();
    revisions = [
      {
        id: String(START),
        document_type: "terms",
        content: startingLegalTexts("terms"),
        created_by: null,
        created_at: "",
      },
    ];
    mocked.getFirstDraftRevision.mockImplementation(() => Promise.resolve(revisions[0]));
    mocked.listLegalVersions.mockResolvedValue([]);
    mocked.withLegalTransaction.mockImplementation((work) => work({} as never));
    mocked.getLatestDraftRevisions.mockImplementation(() =>
      Promise.resolve([...revisions].reverse().slice(0, 2)),
    );
    mocked.insertDraftRevision.mockImplementation((row) => {
      revisions.push({ ...row, id: String(START + revisions.length), created_at: "" });
      return Promise.resolve();
    });
    mocked.deleteDraftRevision.mockImplementation((id) => {
      revisions = revisions.filter((revision) => revision.id !== id);
      return Promise.resolve();
    });
  });

  const textAt = async (path: string, language: "en" | "de" = "en") =>
    findNode((await getLegalDraft("terms", language)).nodes, path)?.value;

  it("shows the names of the values, not the values", async () => {
    expect(await textAt(AGE_RULE)).toContain("{{minAgeYears}}");
  });

  it("saves a passage and records the text before and after", async () => {
    const value = "Members are {{minAgeYears}} or older.";
    await updateLegalDraft("terms", "en", { path: AGE_RULE, value, revision: START }, "officer");
    expect(await textAt(AGE_RULE)).toBe(value);
    expect(await textAt(AGE_RULE, "de")).not.toBe(value);
    expect(insertAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        metadata: expect.objectContaining({
          oldValue: expect.stringContaining("at least {{minAgeYears}}") as unknown,
          newValue: value,
        }) as unknown,
      }),
    );
  });

  it("refuses a passage that doesn't exist and a value nobody defined", async () => {
    const save = (path: string, value: string) =>
      updateLegalDraft("terms", "en", { path, value, revision: START }, "officer");
    for (const path of ["section99.title", "section1", "noLabel"]) {
      await expect(save(path, "New")).rejects.toMatchObject({ code: "LEGAL_TEXT_NOT_FOUND" });
    }
    await expect(save(AGE_RULE, "{{ageOfWisdom}}")).rejects.toMatchObject({
      code: "LEGAL_TEXT_UNKNOWN_VALUE",
    });
    expect(revisions).toHaveLength(1);
  });

  it("removes a part in every language, records its texts, and takes that back", async () => {
    const before = await textAt("section1.title", "de");
    const removal = { action: "remove", path: "section1", revision: START } as const;
    await restructureLegalDraft("terms", removal, "officer");
    expect(await textAt("section1.title", "de")).not.toBe(before);
    expect(insertAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "restructure",
        metadata: expect.objectContaining({
          path: "section1",
          removed: expect.objectContaining({
            de: expect.arrayContaining([before]) as unknown,
          }) as unknown,
        }) as unknown,
      }),
    );
    const { canUndo, revision } = await getLegalDraft("terms", "de");
    expect(canUndo).toBe(true);
    await undoLegalDraftChange("terms", revision, "officer");
    expect(await textAt("section1.title", "de")).toBe(before);
    expect((await getLegalDraft("terms", "de")).canUndo).toBe(false);
    await expect(undoLegalDraftChange("terms", START, "officer")).rejects.toMatchObject({
      code: "LEGAL_NOTHING_TO_UNDO",
    });
  });

  it("refuses a change of an older state, of a missing part, or one that isn't offered", async () => {
    const attempt = (path: string, revision = START) =>
      restructureLegalDraft("terms", { action: "remove", path, revision }, "officer");
    await expect(attempt("section1", START + 1)).rejects.toMatchObject({
      code: "LEGAL_DRAFT_CHANGED",
    });
    await expect(attempt("section99")).rejects.toMatchObject({ code: "LEGAL_TEXT_NOT_FOUND" });
    await expect(attempt("title")).rejects.toMatchObject({ code: "LEGAL_STRUCTURE_INVALID" });
    expect(revisions).toHaveLength(1);
  });

  it("doesn't publish a text with an unknown value", async () => {
    revisions[0].content.de.title = "{{unbekannt}}";
    await expect(publishLegalDocument(PUBLICATION, "officer")).rejects.toMatchObject({
      code: "LEGAL_TEXT_UNKNOWN_VALUE",
    });
    expect(mocked.insertLegalVersion).not.toHaveBeenCalled();
  });

  it("doesn't publish while a new part has no text", async () => {
    const step = { action: "add", path: "section1", kind: "section", revision: START } as const;
    await restructureLegalDraft("terms", step, "officer");
    expect((await getLegalDraft("terms", "en")).missing).toEqual({
      en: 2,
      de: 2,
      fr: 2,
      es: 2,
      el: 2,
    });
    await expect(publishLegalDocument(PUBLICATION, "officer")).rejects.toMatchObject({
      code: "LEGAL_TEXT_MISSING",
      details: { language: "en", path: "section2.title" },
    });
    expect(mocked.insertLegalVersion).not.toHaveBeenCalled();
  });

  it("shows the first text with a version from before the snapshots", async () => {
    mocked.getCurrentLegalVersion.mockResolvedValue({ id: "old", version: "2024-06-01" } as never);
    mocked.getLegalSnapshot.mockResolvedValue(null);
    const value = "Members are older.";
    await updateLegalDraft("terms", "en", { path: AGE_RULE, value, revision: START }, "officer");
    const { content, legacyWithoutSnapshot } = await getCurrentLegalDocument("terms", "en");
    expect(legacyWithoutSnapshot).toBe(true);
    expect(content).toMatchObject({ effectiveDateValue: "2024-06-01" });
    expect(JSON.stringify(content)).toContain("at least 13");
    expect(JSON.stringify(content)).not.toContain(value);
  });

  it("finds nothing to publish when only labels of the app differ", async () => {
    mocked.listLegalVersions.mockResolvedValue([{ id: "latest" }] as never);
    const published = Object.entries(startingLegalTexts("terms")).map(
      ([language, content]) =>
        [
          language,
          putInValues(content, defaultParameterValues(), language as SupportedLegalLanguage),
        ] as const,
    );
    mocked.listSnapshotContents.mockResolvedValue(new Map(published));
    expect((await getUnpublishedChanges()).terms).toBe(false);
  });

  it("has no draft to show without a text in the database", async () => {
    revisions = [];
    await expect(getLegalDraft("terms", "en")).rejects.toMatchObject({
      code: "LEGAL_TEXT_UNAVAILABLE",
    });
  });

  it("says that a document without a publication waits for one", async () => {
    await expect(getUnpublishedChanges()).resolves.toEqual({
      terms: true,
      privacy: true,
      cookie: true,
    });
  });

  it("answers for a known language only, and saves only for a signed-in person", async () => {
    const res = { json: jest.fn() } as unknown as Response;
    const request = (language: string) =>
      ({ params: { documentType: "terms", language }, body: {} }) as unknown as Request;
    await expect(getLegalDraftHandler(request("xx"), res)).rejects.toMatchObject({
      code: "LEGAL_LANGUAGE_UNSUPPORTED",
    });
    for (const handler of [
      updateLegalDraftHandler,
      restructureLegalDraftHandler,
      undoLegalDraftHandler,
    ]) {
      await expect(handler(request("en"), res)).rejects.toMatchObject({ status: 401 });
    }
    await getLegalDraftHandler(request("en"), res);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ revision: START, nodes: expect.any(Array) as unknown }),
    );
  });
});
