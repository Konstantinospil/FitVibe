import { Router } from "express";
import { requireAccessToken } from "../auth/auth.middleware.js";
import { rateLimit } from "../common/rateLimiter.js";
import { asyncHandler } from "../../utils/async-handler.js";
import {
  deleteFastHandler,
  endFastHandler,
  getRunningFastHandler,
  listFastsHandler,
  listFastsInRangeHandler,
  startFastHandler,
  updateFastHandler,
} from "./fasts.controller.js";

/** The fasting tracker, for adults only (FR-018, US-25.3). */
export const fastsRouter = Router();

fastsRouter.get("/", rateLimit("fasts_read"), requireAccessToken, asyncHandler(listFastsHandler));
fastsRouter.get(
  "/running",
  rateLimit("fasts_read"),
  requireAccessToken,
  asyncHandler(getRunningFastHandler),
);
fastsRouter.get(
  "/range",
  rateLimit("fasts_read"),
  requireAccessToken,
  asyncHandler(listFastsInRangeHandler),
);
fastsRouter.post("/", rateLimit("fasts_write"), requireAccessToken, asyncHandler(startFastHandler));
fastsRouter.post(
  "/:id/end",
  rateLimit("fasts_write"),
  requireAccessToken,
  asyncHandler(endFastHandler),
);
fastsRouter.patch(
  "/:id",
  rateLimit("fasts_write"),
  requireAccessToken,
  asyncHandler(updateFastHandler),
);
fastsRouter.delete(
  "/:id",
  rateLimit("fasts_write"),
  requireAccessToken,
  asyncHandler(deleteFastHandler),
);
