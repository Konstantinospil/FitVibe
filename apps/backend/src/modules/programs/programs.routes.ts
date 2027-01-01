import { Router } from "express";

import {
  createProgramHandler,
  deleteProgramHandler,
  getProgramHandler,
  getProgramWorkoutHandler,
  listProgramsHandler,
  updateProgramHandler,
} from "./programs.controller.js";
import { requireAccessToken } from "../auth/auth.middleware.js";
import { rateLimit } from "../common/rateLimiter.js";
import { asyncHandler } from "../../utils/async-handler.js";

/** Training programs (ADR-081, US-4.7). */
export const programsRouter = Router();

programsRouter.get(
  "/",
  rateLimit("programs_list"),
  requireAccessToken,
  asyncHandler(listProgramsHandler),
);
programsRouter.post(
  "/",
  rateLimit("programs_create"),
  requireAccessToken,
  asyncHandler(createProgramHandler),
);
programsRouter.get(
  "/:id",
  rateLimit("programs_get"),
  requireAccessToken,
  asyncHandler(getProgramHandler),
);
programsRouter.get(
  "/:id/workouts/:workoutId",
  rateLimit("programs_get"),
  requireAccessToken,
  asyncHandler(getProgramWorkoutHandler),
);
programsRouter.patch(
  "/:id",
  rateLimit("programs_update"),
  requireAccessToken,
  asyncHandler(updateProgramHandler),
);
programsRouter.delete(
  "/:id",
  rateLimit("programs_delete"),
  requireAccessToken,
  asyncHandler(deleteProgramHandler),
);
