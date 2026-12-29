import type { Request, Response } from "express";
import {
  getLegalDraft,
  getUnpublishedChanges,
  publishLegalDocument,
  updateLegalDraft,
} from "../../../../apps/backend/src/modules/legal/legal.service.js";
import * as repository from "../../../../apps/backend/src/modules/legal/legal.repository.js";
import {
  getLegalDraftHandler,
  updateLegalDraftHandler,
} from "../../../../apps/backend/src/modules/legal/legal.controller.js";
import { insertAudit } from "../../../../apps/backend/src/modules/common/audit.util.js";

jest.mock("../../../../apps/backend/src/modules/legal/legal.repository.js");
jest.mock("../../../../apps/backend/src/modules/common/audit.util.js", () => ({
  insertAudit: jest.fn(),
}));

const mocked = jest.mocked(repository);
const AGE_RULE = "section1.items.0";

describe("drafts of legal texts", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mocked.getActiveLegalTranslationRows.mockResolvedValue([]);
    mocked.listLegalVersions.mockResolvedValue([]);
    mocked.withLegalTransaction.mockImplementation((work) => work({} as never));
  });

  it("shows the names of the values, not the values", async () => {
    const passages = await getLegalDraft("terms", "en");
    expect(passages.find(({ path }) => path === AGE_RULE)?.value).toContain("{{minAgeYears}}");
  });

  it("saves a passage and records the text before and after", async () => {
    const value = "Members are {{minAgeYears}} or older.";
    await updateLegalDraft("terms", "en", { path: AGE_RULE, value }, "officer");
    expect(mocked.saveLegalTranslation).toHaveBeenCalledWith(
      "terms",
      "en",
      AGE_RULE,
      value,
      "officer",
      expect.anything(),
    );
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
    await expect(
      updateLegalDraft("terms", "en", { path: "section99.title", value: "New" }, "officer"),
    ).rejects.toMatchObject({ code: "LEGAL_TEXT_NOT_FOUND" });
    await expect(
      updateLegalDraft("terms", "en", { path: AGE_RULE, value: "{{ageOfWisdom}}" }, "officer"),
    ).rejects.toMatchObject({ code: "LEGAL_TEXT_UNKNOWN_VALUE" });
    expect(mocked.saveLegalTranslation).not.toHaveBeenCalled();
  });

  it("doesn't publish a text with an unknown value", async () => {
    mocked.getActiveLegalTranslationRows.mockResolvedValue([
      { language: "de", key_path: "title", value: "{{unbekannt}}" },
    ] as never);
    await expect(
      publishLegalDocument(
        { documentType: "terms", changeClass: "editorial", userAction: "none" },
        "officer",
      ),
    ).rejects.toMatchObject({ code: "LEGAL_TEXT_UNKNOWN_VALUE" });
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
    await expect(updateLegalDraftHandler(request("en"), res)).rejects.toMatchObject({
      status: 401,
    });
    await getLegalDraftHandler(request("en"), res);
    expect(res.json).toHaveBeenCalledWith({ passages: expect.any(Array) as unknown });
  });
});
