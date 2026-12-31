import type { Request, Response } from "express";
import {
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
import type { LegalDraftRevisionRow } from "../../../../apps/backend/src/modules/legal/legal.types.js";
import { insertAudit } from "../../../../apps/backend/src/modules/common/audit.util.js";

jest.mock("../../../../apps/backend/src/modules/legal/legal.repository.js");
jest.mock("../../../../apps/backend/src/modules/common/audit.util.js", () => ({
  insertAudit: jest.fn(),
}));

const mocked = jest.mocked(repository);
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
    revisions = [];
    mocked.getActiveLegalTranslationRows.mockResolvedValue([]);
    mocked.listLegalVersions.mockResolvedValue([]);
    mocked.withLegalTransaction.mockImplementation((work) => work({} as never));
    mocked.getLatestDraftRevisions.mockImplementation(() =>
      Promise.resolve([...revisions].reverse().slice(0, 2)),
    );
    mocked.insertDraftRevision.mockImplementation((row) => {
      revisions.push({ ...row, id: String(revisions.length + 1), created_at: "" });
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
    await updateLegalDraft("terms", "en", { path: AGE_RULE, value, revision: 0 }, "officer");
    expect(await textAt(AGE_RULE)).toBe(value);
    expect(await textAt(AGE_RULE, "de")).not.toBe(value);
    expect(mocked.saveLegalTranslation).not.toHaveBeenCalled();
    expect(insertAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        metadata: expect.objectContaining({
          oldValue: expect.stringContaining("at least {{minAgeYears}}") as unknown,
          newValue: value,
        }) as unknown,
      }),
    );
  });

  it("saves a label of the app where the app reads it", async () => {
    const { labels } = await getLegalDraft("cookie", "en");
    expect(labels).toContainEqual({ path: "actions.rejectAll", value: expect.any(String) });
    const label = { path: "actions.rejectAll", value: "No, thanks", revision: 0 };
    await updateLegalDraft("cookie", "en", label, "officer");
    expect(mocked.saveLegalTranslation).toHaveBeenCalledWith(
      "cookie",
      "en",
      label.path,
      label.value,
      "officer",
      expect.anything(),
    );
    expect(revisions).toEqual([]);
  });

  it("refuses a passage that doesn't exist and a value nobody defined", async () => {
    const save = (path: string, value: string) =>
      updateLegalDraft("terms", "en", { path, value, revision: 0 }, "officer");
    for (const path of ["section99.title", "section1", "noLabel"]) {
      await expect(save(path, "New")).rejects.toMatchObject({ code: "LEGAL_TEXT_NOT_FOUND" });
    }
    await expect(save(AGE_RULE, "{{ageOfWisdom}}")).rejects.toMatchObject({
      code: "LEGAL_TEXT_UNKNOWN_VALUE",
    });
    expect(revisions).toEqual([]);
  });

  it("removes a part in every language, records its texts, and takes that back", async () => {
    const before = await textAt("section1.title", "de");
    const removal = { action: "remove", path: "section1", revision: 0 } as const;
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
    await expect(undoLegalDraftChange("terms", 1, "officer")).rejects.toMatchObject({
      code: "LEGAL_NOTHING_TO_UNDO",
    });
  });

  it("refuses a change of an older state, of a missing part, or one that isn't offered", async () => {
    const attempt = (path: string, revision = 0) =>
      restructureLegalDraft("terms", { action: "remove", path, revision }, "officer");
    await expect(attempt("section1", 7)).rejects.toMatchObject({ code: "LEGAL_DRAFT_CHANGED" });
    await expect(attempt("section99")).rejects.toMatchObject({ code: "LEGAL_TEXT_NOT_FOUND" });
    await expect(attempt("title")).rejects.toMatchObject({ code: "LEGAL_STRUCTURE_INVALID" });
    expect(revisions).toEqual([]);
  });

  it("doesn't publish a text with an unknown value", async () => {
    mocked.getActiveLegalTranslationRows.mockResolvedValue([
      { language: "de", key_path: "title", value: "{{unbekannt}}" },
    ] as never);
    await expect(publishLegalDocument(PUBLICATION, "officer")).rejects.toMatchObject({
      code: "LEGAL_TEXT_UNKNOWN_VALUE",
    });
    expect(mocked.insertLegalVersion).not.toHaveBeenCalled();
  });

  it("doesn't publish while a new part has no text", async () => {
    const step = { action: "add", path: "section1", kind: "section", revision: 0 } as const;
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
      expect.objectContaining({ revision: 0, nodes: expect.any(Array) as unknown }),
    );
  });
});
