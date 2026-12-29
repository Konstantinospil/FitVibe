import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import express, { type NextFunction, type Request, type Response } from "express";
import request from "supertest";
import type { Knex } from "knex";
import { insertAudit } from "../../../../apps/backend/src/modules/common/audit.util.js";
import {
  assertTrackingConsent,
  withTrackingConsent,
} from "../../../../apps/backend/src/modules/consent/tracking-consent.service.js";
import { withAthleteLocked } from "../../../../apps/backend/src/modules/fasts/fasts.repository.js";
import * as repo from "../../../../apps/backend/src/modules/users/users.body-progress.repository.js";
import { usersBodyProgressRouter } from "../../../../apps/backend/src/modules/users/users.body-progress.routes.js";
import { prepareImage } from "../../../../apps/backend/src/services/imageUpload.service.js";
import {
  readStorageObject,
  removeStorageObjects,
  saveUserProgressPhotoFile,
} from "../../../../apps/backend/src/services/mediaStorage.service.js";
import { HttpError } from "../../../../apps/backend/src/utils/http.js";

jest.mock("../../../../apps/backend/src/modules/common/audit.util.js");
jest.mock("../../../../apps/backend/src/modules/consent/tracking-consent.service.js");
jest.mock("../../../../apps/backend/src/modules/fasts/fasts.repository.js");
jest.mock("../../../../apps/backend/src/modules/users/users.body-progress.repository.js");
jest.mock("../../../../apps/backend/src/services/mediaStorage.service.js");
jest.mock("../../../../apps/backend/src/services/imageUpload.service.js", () => ({
  PHOTO_RENDITION: { mimeType: "image/jpeg" },
  prepareImage: jest.fn(),
  singleImageUpload: () => (_req: Request, _res: Response, next: NextFunction) => next(),
}));
jest.mock("../../../../apps/backend/src/modules/common/rateLimiter.js", () => ({
  rateLimit: () => (_req: Request, _res: Response, next: NextFunction) => next(),
}));
jest.mock("../../../../apps/backend/src/modules/auth/auth.middleware.js", () => ({
  requireAccessToken: (req: Request, _res: Response, next: NextFunction) => {
    req.user = { sub: "athlete" } as Request["user"];
    next();
  },
}));

const PATH = "/me/body-progress/photos";
const ID = "33333333-3333-4333-8333-333333333333";
const FILE = "progress/athlete/a.jpg";
const trx = {} as Knex.Transaction;
const mockRepo = jest.mocked(repo);
const row: repo.ProgressPhotoRow = {
  id: ID,
  storage_key: FILE,
  mime_type: "image/jpeg",
  bytes: 5,
  taken_on: "2026-12-01",
  created_at: new Date("2026-12-02T10:00:00.000Z"),
};
const photo = {
  id: ID,
  fileUrl: `/api/v1/users${PATH}/${ID}`,
  takenOn: "2026-12-01",
  createdAt: "2026-12-02T10:00:00.000Z",
};
const consentRequired = () => new HttpError(403, "E.CONSENT.REQUIRED", "CONSENT_REQUIRED");

const app = express();
app.use(express.json());
app.use(usersBodyProgressRouter);
app.use((error: HttpError, _req: Request, res: Response, _next: NextFunction) => {
  res.status(error.status ?? 500).json({ code: error.code });
});
const add = (takenOn = "2026-12-01") => request(app).post(PATH).send({ takenOn });

/** The rules around progress photos, without a database or files (US-25.6). */
describe("progress photos", () => {
  beforeEach(() => {
    jest.resetAllMocks();
    jest.mocked(withTrackingConsent).mockImplementation((_userId, work) => work(trx));
    jest.mocked(withAthleteLocked).mockImplementation((_userId, work) => work(trx));
    jest
      .mocked(prepareImage)
      .mockResolvedValue({ buffer: Buffer.from("image"), mimeType: "image/jpeg" });
    jest.mocked(saveUserProgressPhotoFile).mockResolvedValue({ storageKey: FILE, bytes: 5 });
    mockRepo.findProgressPhoto.mockResolvedValue(row);
  });

  it("lists one page, and refuses a wrong day", async () => {
    mockRepo.listProgressPhotos.mockResolvedValue({ rows: [row], total: 9 });
    const page = await request(app).get(`${PATH}?limit=1&offset=3&day=2026-12-01`);
    expect(page.body).toEqual({ photos: [photo], total: 9, limit: 1, offset: 3 });
    expect((await request(app).get(`${PATH}?day=2026-02-30`)).status).toBe(400);
  });

  it("adds a photo and audits it without its day", async () => {
    const response = await add();
    expect([response.status, response.body]).toEqual([201, photo]);
    expect(insertAudit).toHaveBeenCalledWith({
      actorUserId: "athlete",
      entityType: "body_progress",
      action: "photo_uploaded",
      entityId: expect.any(String),
    });
  });

  it("checks day and consent before it touches the image", async () => {
    expect((await add("2999-01-01")).body.code).toBe("E.PROGRESS_PHOTO.DAY_IN_FUTURE");
    jest.mocked(assertTrackingConsent).mockRejectedValue(consentRequired());
    expect((await add()).status).toBe(403);
    expect(prepareImage).not.toHaveBeenCalled();
  });

  it("removes the file again when the consent was withdrawn meanwhile", async () => {
    jest.mocked(withTrackingConsent).mockRejectedValue(consentRequired());
    expect((await add()).status).toBe(403);
    expect(removeStorageObjects).toHaveBeenCalledWith([FILE]);
    expect(insertAudit).not.toHaveBeenCalled();
  });

  it("serves the image without letting it be cached, and 404 when the file is gone", async () => {
    jest.mocked(readStorageObject).mockResolvedValueOnce(Buffer.from("image"));
    const image = await request(app).get(`${PATH}/${ID}`);
    expect(image.headers["cache-control"]).toBe("private, no-store");

    jest.mocked(readStorageObject).mockRejectedValueOnce(new Error("ENOENT"));
    expect((await request(app).get(`${PATH}/${ID}`)).status).toBe(404);
    mockRepo.findProgressPhoto.mockResolvedValue(undefined);
    expect((await request(app).get(`${PATH}/${ID}`)).body.code).toBe("E.PROGRESS_PHOTO.NOT_FOUND");
  });

  it("deletes record and file together, and says so when the file can't go", async () => {
    expect((await request(app).delete(`${PATH}/${ID}`)).status).toBe(204);
    expect(mockRepo.deleteProgressPhoto).toHaveBeenCalledWith("athlete", ID, trx);
    expect(removeStorageObjects).toHaveBeenCalledWith([FILE]);

    jest.mocked(insertAudit).mockClear();
    jest.mocked(removeStorageObjects).mockRejectedValueOnce(new Error("disk error"));
    expect((await request(app).delete(`${PATH}/${ID}`)).status).toBe(500);
    mockRepo.findProgressPhoto.mockResolvedValue(undefined);
    expect((await request(app).delete(`${PATH}/${ID}`)).status).toBe(404);
    expect(insertAudit).not.toHaveBeenCalled();
  });
});
