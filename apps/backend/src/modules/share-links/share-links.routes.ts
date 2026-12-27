import { Router } from "express";

import { asyncHandler } from "../../utils/async-handler.js";
import { requireAccessToken } from "../auth/auth.middleware.js";
import { rateLimit } from "../common/rateLimiter.js";
import {
  createShareLinkHandler,
  listShareLinksHandler,
  openShareLinkHandler,
  revokeShareLinkHandler,
} from "./share-links.controller.js";

/** Links to single workouts, for signed-in athletes (ADR-071, ADR-027). */
export const shareLinksRouter = Router();

shareLinksRouter.get(
  "/",
  rateLimit("share_links_list"),
  requireAccessToken,
  asyncHandler(listShareLinksHandler),
);
shareLinksRouter.post(
  "/",
  rateLimit("share_links_create"),
  requireAccessToken,
  asyncHandler(createShareLinkHandler),
);
shareLinksRouter.delete(
  "/:id",
  rateLimit("share_links_revoke"),
  requireAccessToken,
  asyncHandler(revokeShareLinkHandler),
);
shareLinksRouter.get(
  "/open/:token",
  rateLimit("share_links_open"),
  requireAccessToken,
  asyncHandler(openShareLinkHandler),
);
