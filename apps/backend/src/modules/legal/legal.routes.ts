import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../../utils/async-handler.js";
import { validate } from "../../utils/validation.js";
import { requireAccessToken } from "../auth/auth.middleware.js";
import { requireRole } from "../common/rbac.middleware.js";
import { rateLimit } from "../common/rateLimiter.js";
import {
  cancelParameterChangeHandler,
  changeParametersHandler,
  getParameterOverviewHandler,
} from "../parameters/parameters.controller.js";
import {
  getLegalDocumentHandler,
  getLegalDraftHandler,
  getUnpublishedChangesHandler,
  restructureLegalDraftHandler,
  undoLegalDraftHandler,
  updateLegalDraftHandler,
  getLegalVersionsHandler,
  listLegalPublicationsHandler,
  publishLegalDocumentHandler,
} from "./legal.controller.js";
import { LEGAL_ADDABLE_KINDS, LEGAL_MOVE_DIRECTIONS } from "./legal.structure.js";

const PublishLegalDocumentSchema = z.object({
  changeClass: z.enum(["editorial", "material"]),
  userAction: z.enum(["none", "acknowledge", "accept", "renew_consent"]),
  effectiveAt: z.string().datetime().optional(),
});

const LEGAL_TEXT_MAX_LENGTH = 10_000;
const REASON_MAX_LENGTH = 1000;
const PASSAGE_PATH_MAX_LENGTH = 200;

const passagePath = z.string().min(1).max(PASSAGE_PATH_MAX_LENGTH);
/** The revision of the draft that the person saw; 0 before its first change. */
const revision = z.number().int().nonnegative();
const UpdateLegalTextSchema = z.object({
  revision,
  path: passagePath,
  value: z.string().trim().min(1).max(LEGAL_TEXT_MAX_LENGTH),
});
const RestructureLegalDraftSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("add"),
    revision,
    path: passagePath,
    kind: z.enum(LEGAL_ADDABLE_KINDS),
  }),
  z.object({ action: z.literal("remove"), revision, path: passagePath }),
  z.object({
    action: z.literal("move"),
    revision,
    path: passagePath,
    direction: z.enum(LEGAL_MOVE_DIRECTIONS),
  }),
]);
const UndoLegalDraftSchema = z.object({ revision });
const totpCode = z.string().regex(/^\d{6}$/);
const ChangeParametersSchema = z.object({
  changes: z.record(z.string(), z.union([z.string(), z.number()])),
  reason: z.string().trim().min(1).max(REASON_MAX_LENGTH),
  effectiveAt: z.string().datetime().optional(),
  totpCode,
});
const CancelParameterChangeSchema = z.object({ totpCode });

export const legalRouter = Router();

legalRouter.get(
  "/parameters",
  rateLimit("legal_parameters"),
  requireAccessToken,
  requireRole("legal_officer"),
  asyncHandler(getParameterOverviewHandler),
);
legalRouter.post(
  "/parameters/changes",
  rateLimit("legal_parameters_change"),
  requireAccessToken,
  requireRole("legal_officer"),
  validate(ChangeParametersSchema),
  asyncHandler(changeParametersHandler),
);
legalRouter.post(
  "/parameters/changes/:changeId/cancel",
  rateLimit("legal_parameters_change"),
  requireAccessToken,
  requireRole("legal_officer"),
  validate(CancelParameterChangeSchema),
  asyncHandler(cancelParameterChangeHandler),
);
legalRouter.get(
  "/drafts",
  rateLimit("legal_drafts"),
  requireAccessToken,
  requireRole("legal_officer"),
  asyncHandler(getUnpublishedChangesHandler),
);
legalRouter.get(
  "/drafts/:documentType/:language",
  rateLimit("legal_drafts"),
  requireAccessToken,
  requireRole("legal_officer"),
  asyncHandler(getLegalDraftHandler),
);
legalRouter.put(
  "/drafts/:documentType/:language",
  rateLimit("legal_drafts_update"),
  requireAccessToken,
  requireRole("legal_officer"),
  validate(UpdateLegalTextSchema),
  asyncHandler(updateLegalDraftHandler),
);
legalRouter.post(
  "/drafts/:documentType/structure",
  rateLimit("legal_drafts_update"),
  requireAccessToken,
  requireRole("legal_officer"),
  validate(RestructureLegalDraftSchema),
  asyncHandler(restructureLegalDraftHandler),
);
legalRouter.post(
  "/drafts/:documentType/undo",
  rateLimit("legal_drafts_update"),
  requireAccessToken,
  requireRole("legal_officer"),
  validate(UndoLegalDraftSchema),
  asyncHandler(undoLegalDraftHandler),
);

legalRouter.get(
  "/versions",
  rateLimit("legal_versions", 60, 60),
  asyncHandler(getLegalVersionsHandler),
);
legalRouter.get(
  "/documents/:documentType",
  rateLimit("legal_document", 60, 60),
  asyncHandler(getLegalDocumentHandler),
);

legalRouter.get(
  "/publications",
  rateLimit("legal_publications_list", 30, 60),
  requireAccessToken,
  requireRole("legal_officer"),
  asyncHandler(listLegalPublicationsHandler),
);

legalRouter.post(
  "/publications/:documentType",
  rateLimit("legal_publications_publish", 10, 60),
  requireAccessToken,
  requireRole("legal_officer"),
  validate(PublishLegalDocumentSchema),
  asyncHandler(publishLegalDocumentHandler),
);
