import express, { type NextFunction, type Request, type Response } from "express";
import request from "supertest";

import { env } from "../../../apps/backend/src/config/env.js";
import { logger } from "../../../apps/backend/src/config/logger.js";
import { httpLogger } from "../../../apps/backend/src/middlewares/request-logger.js";

const REQUEST_ID = "0d9e8f7a-2222-4333-9444-555566667777";
const USER_ID = "6b1f0c1e-1111-4222-8333-444455556666";

function createApp(user?: { sub: string }) {
  const users = express.Router();
  users.get("/:alias", (_req, res) => {
    res.status(200).json({ ok: true });
  });
  const app = express();
  app.use((req: Request, _res: Response, next: NextFunction) => {
    req.requestId = REQUEST_ID;
    req.user = user as Request["user"];
    next();
  });
  app.use(httpLogger);
  app.get("/health", (_req, res) => {
    res.sendStatus(200);
  });
  app.use("/api/v1/users", users);
  return app;
}

describe("request log", () => {
  let info: jest.SpyInstance;

  beforeEach(() => {
    jest.replaceProperty(env, "NODE_ENV", "production");
    info = jest.spyOn(logger, "info").mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("logs the route pattern, status and duration, not the address", async () => {
    await request(createApp({ sub: USER_ID }))
      .get("/api/v1/users/anna?token=abc")
      .expect(200);

    expect(info).toHaveBeenCalledTimes(1);
    expect(info).toHaveBeenCalledWith(
      expect.objectContaining({
        requestId: REQUEST_ID,
        userId: USER_ID,
        method: "GET",
        route: "/api/v1/users/:alias",
        status: 200,
        responseTimeMs: expect.any(Number) as unknown,
      }),
      "http_request",
    );
  });

  it("names no user when nobody is signed in", async () => {
    await request(createApp()).get("/api/v1/users/anna").expect(200);

    expect(info.mock.calls[0][0]).not.toHaveProperty("userId");
  });

  it("skips health checks", async () => {
    await request(createApp()).get("/health").expect(200);

    expect(info).not.toHaveBeenCalled();
  });
});
