import { Router } from "express";

import { requireAccessToken } from "../auth/auth.middleware.js";
import { rateLimit } from "../common/rateLimiter.js";
import {
  exercisesHandler,
  exportHandler,
  personalRecordsHandler,
  plansHandler,
  summaryHandler,
  trendsHandler,
  vibeBalanceHandler,
  vibePointsHandler,
} from "./progress.controller.js";
import { asyncHandler } from "../../utils/async-handler.js";

export const progressRouter = Router();

progressRouter.get(
  "/summary",
  rateLimit("progress_summary"),
  requireAccessToken,
  asyncHandler(summaryHandler),
);
progressRouter.get(
  "/trends",
  rateLimit("progress_trends"),
  requireAccessToken,
  asyncHandler(trendsHandler),
);
progressRouter.get(
  "/exercises",
  rateLimit("progress_exercises"),
  requireAccessToken,
  asyncHandler(exercisesHandler),
);
progressRouter.get(
  "/plans",
  rateLimit("progress_plans"),
  requireAccessToken,
  asyncHandler(plansHandler),
);
progressRouter.get(
  "/records",
  rateLimit("progress_records"),
  requireAccessToken,
  asyncHandler(personalRecordsHandler),
);
progressRouter.get(
  "/vibes",
  rateLimit("progress_vibes"),
  requireAccessToken,
  asyncHandler(vibePointsHandler),
);
progressRouter.get(
  "/vibe-balance",
  rateLimit("progress_vibe_balance"),
  requireAccessToken,
  asyncHandler(vibeBalanceHandler),
);
progressRouter.get(
  "/export",
  rateLimit("progress_export"),
  requireAccessToken,
  asyncHandler(exportHandler),
);
