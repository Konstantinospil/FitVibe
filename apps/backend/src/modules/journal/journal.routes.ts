import { Router } from "express";
import { requireAccessToken } from "../auth/auth.middleware.js";
import { rateLimit } from "../common/rateLimiter.js";
import { asyncHandler } from "../../utils/async-handler.js";
import {
  deleteJournalHandler,
  listJournalHandler,
  saveJournalHandler,
} from "./journal.controller.js";

/** The daily Journal (FR-018, US-25.1). */
export const journalRouter = Router();

journalRouter.get(
  "/",
  rateLimit("journal_read"),
  requireAccessToken,
  asyncHandler(listJournalHandler),
);
journalRouter.put(
  "/:date",
  rateLimit("journal_write"),
  requireAccessToken,
  asyncHandler(saveJournalHandler),
);
journalRouter.delete(
  "/:date",
  rateLimit("journal_write"),
  requireAccessToken,
  asyncHandler(deleteJournalHandler),
);
