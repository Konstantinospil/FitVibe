import { Router } from "express";

import {
  deleteWorkoutHandler,
  getWorkoutHandler,
  listWorkoutsHandler,
  planWorkoutHandler,
  saveWorkoutHandler,
  updateWorkoutHandler,
} from "./workouts.controller.js";
import { requireAccessToken } from "../auth/auth.middleware.js";
import { rateLimit } from "../common/rateLimiter.js";
import { asyncHandler } from "../../utils/async-handler.js";

/** Reusable workouts (ADR-052, US-4.6). */
export const workoutsRouter = Router();

workoutsRouter.get(
  "/",
  rateLimit("workouts_list"),
  requireAccessToken,
  asyncHandler(listWorkoutsHandler),
);
workoutsRouter.post(
  "/",
  rateLimit("workouts_create"),
  requireAccessToken,
  asyncHandler(saveWorkoutHandler),
);
workoutsRouter.get(
  "/:id",
  rateLimit("workouts_get"),
  requireAccessToken,
  asyncHandler(getWorkoutHandler),
);
workoutsRouter.patch(
  "/:id",
  rateLimit("workouts_update"),
  requireAccessToken,
  asyncHandler(updateWorkoutHandler),
);
workoutsRouter.delete(
  "/:id",
  rateLimit("workouts_delete"),
  requireAccessToken,
  asyncHandler(deleteWorkoutHandler),
);
workoutsRouter.post(
  "/:id/plan",
  rateLimit("workouts_plan"),
  requireAccessToken,
  asyncHandler(planWorkoutHandler),
);
