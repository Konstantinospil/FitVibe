import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import express, { type NextFunction, type Request, type Response } from "express";
import request from "supertest";
import type { Knex } from "knex";
import { db } from "../../../../apps/backend/src/db/connection.js";
import { insertAudit } from "../../../../apps/backend/src/modules/common/audit.util.js";
import * as repo from "../../../../apps/backend/src/modules/share-links/share-links.repository.js";
import { shareLinksRouter } from "../../../../apps/backend/src/modules/share-links/share-links.routes.js";
import { SHARE_LINK_PAGE_MAX_LIMIT } from "../../../../apps/backend/src/modules/share-links/share-links.schemas.js";
import { assertAdultAccount } from "../../../../apps/backend/src/modules/users/users.age-policy.js";
import { readPlannedStructure } from "../../../../apps/backend/src/modules/workouts/workouts.service.js";
import { HttpError } from "../../../../apps/backend/src/utils/http.js";

jest.mock("../../../../apps/backend/src/db/connection.js", () => ({
  db: { transaction: jest.fn() },
}));
jest.mock("../../../../apps/backend/src/modules/common/audit.util.js");
jest.mock("../../../../apps/backend/src/modules/share-links/share-links.repository.js");
jest.mock("../../../../apps/backend/src/modules/users/users.age-policy.js");
jest.mock("../../../../apps/backend/src/modules/workouts/workouts.service.js");
jest.mock("../../../../apps/backend/src/modules/common/idempotency.helpers.js", () => ({
  handleIdempotentRequest: jest.fn(() => Promise.resolve(false)),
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

const SESSION = "11111111-1111-4111-8111-111111111111";
const LINK = "22222222-2222-4222-8222-222222222222";
const mockRepo = jest.mocked(repo);
const trx = {} as Knex.Transaction;

const row = {
  id: LINK,
  session_id: SESSION,
  owner_id: "athlete",
  token: "secret",
  created_at: "2026-12-27T10:00:00.000Z",
  revoked_at: null,
  title: "Leg day",
  completed_at: "2026-12-26T10:00:00.000Z",
};
const session = (status: string, visibility: string) =>
  mockRepo.lockOwnSession.mockResolvedValue({ id: SESSION, status, visibility });

const app = express();
app.use(express.json());
app.use("/share-links", shareLinksRouter);
app.use((error: HttpError, _req: Request, res: Response, _next: NextFunction) => {
  res.status(error.status).json({ code: error.code });
});
const create = (body: object = { session_id: SESSION }) =>
  request(app).post("/share-links").send(body);

const open = (token: string) => request(app).get("/share-links/open").set("X-Share-Token", token);

/** The rules around share links, without a database (ADR-071, US-3.11). */
describe("share links", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest
      .mocked(db.transaction)
      .mockImplementation(((work: (trx: Knex.Transaction) => unknown) => work(trx)) as never);
    jest.mocked(assertAdultAccount).mockResolvedValue(undefined);
    session("completed", "private");
    mockRepo.findOpenLinkId.mockResolvedValue(undefined);
    mockRepo.insertShareLink.mockResolvedValue(LINK);
    mockRepo.findOwnShareLink.mockResolvedValue(row);
  });

  it("creates a link, turns a private workout into a link-only one, and audits no token", async () => {
    const response = await create();
    expect(response.status).toBe(201);
    expect(response.body).toEqual({
      id: LINK,
      token: "secret",
      createdAt: row.created_at,
      session: { id: SESSION, title: "Leg day", completedAt: row.completed_at },
    });
    expect(mockRepo.setSessionVisibility).toHaveBeenCalledWith(SESSION, "link", trx);
    expect(jest.mocked(insertAudit).mock.calls).toEqual([
      [expect.objectContaining({ action: "share_link.create", metadata: { session_id: SESSION } })],
    ]);
  });

  it("returns the open link and leaves a wider visibility alone", async () => {
    session("completed", "public");
    mockRepo.findOpenLinkId.mockResolvedValue(LINK);
    expect((await create()).status).toBe(200);
    expect(mockRepo.insertShareLink).not.toHaveBeenCalled();
    expect(mockRepo.setSessionVisibility).not.toHaveBeenCalled();
    expect(insertAudit).not.toHaveBeenCalled();
  });

  it("refuses a missing or unfinished workout, a restricted account and a wrong request", async () => {
    mockRepo.lockOwnSession.mockResolvedValueOnce(undefined);
    expect((await create()).body).toEqual({ code: "E.SESSION.NOT_FOUND" });

    session("planned", "private");
    const unfinished = await create();
    expect([unfinished.status, unfinished.body.code]).toEqual([
      422,
      "E.SHARE_LINK.SESSION_NOT_COMPLETED",
    ]);

    jest
      .mocked(assertAdultAccount)
      .mockRejectedValueOnce(new HttpError(403, "E.USER.AGE_RESTRICTED", "AGE_RESTRICTED"));
    expect((await create()).status).toBe(403);
    expect((await create({ session_id: "no-uuid" })).status).toBe(400);
    expect(mockRepo.insertShareLink).not.toHaveBeenCalled();
  });

  it("lists one page and refuses one that is too large", async () => {
    mockRepo.listOwnShareLinks.mockResolvedValue({ rows: [row], total: 5 });
    const page = await request(app).get("/share-links?limit=1&offset=2");
    expect(page.body).toMatchObject({ total: 5, limit: 1, offset: 2, data: [{ id: LINK }] });
    const tooLarge = `/share-links?limit=${SHARE_LINK_PAGE_MAX_LIMIT + 1}`;
    expect((await request(app).get(tooLarge)).status).toBe(400);
  });

  it.each([
    ["link", 1],
    ["public", 0],
  ])("revoking the link of a %s workout makes it private %i times", async (visibility, times) => {
    session("completed", visibility);
    mockRepo.findOwnOpenLinkSession.mockResolvedValue(SESSION);
    mockRepo.revokeSessionLink.mockResolvedValue(LINK);
    expect((await request(app).delete(`/share-links/${LINK}`)).status).toBe(204);
    expect(mockRepo.setSessionVisibility).toHaveBeenCalledTimes(times);
    expect(insertAudit).toHaveBeenCalledWith(
      expect.objectContaining({ action: "share_link.revoke" }),
    );
  });

  it("answers 404 when there is no open link to revoke, or another request was faster", async () => {
    mockRepo.findOwnOpenLinkSession.mockResolvedValueOnce(undefined);
    expect((await request(app).delete(`/share-links/${LINK}`)).status).toBe(404);
    mockRepo.findOwnOpenLinkSession.mockResolvedValue(SESSION);
    mockRepo.revokeSessionLink.mockResolvedValue(undefined);
    expect((await request(app).delete(`/share-links/${LINK}`)).status).toBe(404);
    expect((await request(app).delete("/share-links/no-uuid")).status).toBe(400);
    expect(insertAudit).not.toHaveBeenCalled();
  });

  it("opens a link and audits it for others, but not for its owner", async () => {
    const opened = {
      id: LINK,
      session_id: SESSION,
      owner_id: "owner",
      title: "Leg day",
      completed_at: row.completed_at,
      owner_username: "anna",
      owner_display_name: "Anna",
    };
    jest.mocked(readPlannedStructure).mockResolvedValue({ exercises: [], blocks: [] });
    mockRepo.findSharedWorkout.mockResolvedValueOnce(opened);
    expect((await open("secret")).body).toEqual({
      title: "Leg day",
      completedAt: row.completed_at,
      owner: { username: "anna", displayName: "Anna" },
      isOwner: false,
      exercises: [],
      blocks: [],
    });
    expect(insertAudit).toHaveBeenCalledTimes(1);

    mockRepo.findSharedWorkout.mockResolvedValueOnce({ ...opened, owner_id: "athlete" });
    expect((await open("secret")).body.isOwner).toBe(true);
    expect(insertAudit).toHaveBeenCalledTimes(1);
  });

  it("answers 404 for a link that doesn't open", async () => {
    mockRepo.findSharedWorkout.mockResolvedValue(undefined);
    const response = await open("wrong");
    expect([response.status, response.body.code]).toEqual([404, "E.SHARE_LINK.NOT_FOUND"]);
  });
});
