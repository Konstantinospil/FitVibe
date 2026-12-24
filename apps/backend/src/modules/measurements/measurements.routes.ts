import { Router } from "express";
import { requireAccessToken } from "../auth/auth.middleware.js";
import { requireRole } from "../common/rbac.middleware.js";
import { rateLimit } from "../common/rateLimiter.js";
import { asyncHandler } from "../../utils/async-handler.js";
import {
  addBioValue,
  addPerfValue,
  createBioAttribute,
  createPerfAttribute,
  listBioAttributes,
  listBioValues,
  listPerfAttributes,
  listPerfValues,
  listValuesInRange,
  previewWeightImport,
  runWeightImport,
  updateBioVisibility,
  updatePerfVisibility,
} from "./measurements.controller.js";

export const measurementsRouter = Router();

measurementsRouter.get(
  "/biometrics/attributes",
  rateLimit("measurements_bio_list"),
  requireAccessToken,
  asyncHandler(listBioAttributes),
);
measurementsRouter.post(
  "/biometrics/attributes",
  rateLimit("measurements_bio_create"),
  requireAccessToken,
  requireRole("admin"),
  asyncHandler(createBioAttribute),
);
measurementsRouter.get(
  "/biometrics/attributes/:attributeId/values",
  rateLimit("measurements_bio_list"),
  requireAccessToken,
  asyncHandler(listBioValues),
);
measurementsRouter.post(
  "/biometrics/attributes/:attributeId/values",
  rateLimit("measurements_bio_value"),
  requireAccessToken,
  asyncHandler(addBioValue),
);
measurementsRouter.put(
  "/biometrics/attributes/:attributeId/visibility",
  rateLimit("measurements_bio_visibility"),
  requireAccessToken,
  asyncHandler(updateBioVisibility),
);

measurementsRouter.get(
  "/performance/attributes",
  rateLimit("measurements_perf_list"),
  requireAccessToken,
  asyncHandler(listPerfAttributes),
);
measurementsRouter.post(
  "/performance/attributes",
  rateLimit("measurements_perf_create"),
  requireAccessToken,
  requireRole("admin"),
  asyncHandler(createPerfAttribute),
);
measurementsRouter.get(
  "/performance/attributes/:attributeId/values",
  rateLimit("measurements_perf_list"),
  requireAccessToken,
  asyncHandler(listPerfValues),
);
measurementsRouter.post(
  "/performance/attributes/:attributeId/values",
  rateLimit("measurements_perf_value"),
  requireAccessToken,
  asyncHandler(addPerfValue),
);
measurementsRouter.put(
  "/performance/attributes/:attributeId/visibility",
  rateLimit("measurements_perf_visibility"),
  requireAccessToken,
  asyncHandler(updatePerfVisibility),
);

measurementsRouter.get(
  "/values",
  rateLimit("measurements_range"),
  requireAccessToken,
  asyncHandler(listValuesInRange),
);
measurementsRouter.post(
  "/weight-import/preview",
  rateLimit("measurements_import"),
  requireAccessToken,
  asyncHandler(previewWeightImport),
);
measurementsRouter.post(
  "/weight-import",
  rateLimit("measurements_import"),
  requireAccessToken,
  asyncHandler(runWeightImport),
);
