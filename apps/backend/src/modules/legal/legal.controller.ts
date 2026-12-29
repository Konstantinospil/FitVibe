import type { Request, Response } from "express";
import { HttpError, readRouteParam } from "../../utils/http.js";
import {
  isLegalDocumentType,
  toSupportedLegalLanguage,
  type SupportedLegalLanguage,
} from "./legal.registry.js";
import {
  getCurrentLegalDocument,
  getCurrentLegalVersions,
  getLegalDraft,
  getUnpublishedChanges,
  listLegalPublications,
  publishLegalDocument,
  updateLegalDraft,
} from "./legal.service.js";
import type { LegalDocumentType, PublishLegalDocumentInput } from "./legal.types.js";

function parseDocumentType(value: string): LegalDocumentType {
  if (!isLegalDocumentType(value)) {
    throw new HttpError(400, "LEGAL_DOCUMENT_TYPE_INVALID", "Invalid legal document type");
  }
  return value;
}

export async function getLegalVersionsHandler(_req: Request, res: Response): Promise<void> {
  res.json(await getCurrentLegalVersions());
}

export async function getLegalDocumentHandler(req: Request, res: Response): Promise<void> {
  const documentType = parseDocumentType(readRouteParam(req.params.documentType, "documentType"));
  const language = typeof req.query.language === "string" ? req.query.language : "en";
  res.json(await getCurrentLegalDocument(documentType, language));
}

export async function listLegalPublicationsHandler(req: Request, res: Response): Promise<void> {
  const documentType =
    typeof req.query.documentType === "string"
      ? parseDocumentType(req.query.documentType)
      : undefined;
  res.json({ data: await listLegalPublications(documentType) });
}

export async function publishLegalDocumentHandler(req: Request, res: Response): Promise<void> {
  const authUser = req.user ?? null;
  if (!authUser?.sub) {
    throw new HttpError(401, "UNAUTHENTICATED", "UNAUTHENTICATED");
  }
  const body = req.body as Omit<PublishLegalDocumentInput, "documentType">;
  const documentType = parseDocumentType(readRouteParam(req.params.documentType, "documentType"));
  const publication = await publishLegalDocument(
    {
      documentType,
      changeClass: body.changeClass,
      userAction: body.userAction,
      effectiveAt: body.effectiveAt,
    },
    authUser.sub,
  );
  res.status(201).json(publication);
}

function parseDraft(req: Request): [LegalDocumentType, SupportedLegalLanguage] {
  const language = toSupportedLegalLanguage(readRouteParam(req.params.language, "language"));
  if (!language) {
    throw new HttpError(400, "LEGAL_LANGUAGE_UNSUPPORTED", "Unsupported language");
  }
  return [parseDocumentType(readRouteParam(req.params.documentType, "documentType")), language];
}

export async function getUnpublishedChangesHandler(_req: Request, res: Response): Promise<void> {
  res.json({ unpublishedChanges: await getUnpublishedChanges() });
}

export async function getLegalDraftHandler(req: Request, res: Response): Promise<void> {
  res.json({ passages: await getLegalDraft(...parseDraft(req)) });
}

export async function updateLegalDraftHandler(req: Request, res: Response): Promise<void> {
  if (!req.user?.sub) {
    throw new HttpError(401, "UNAUTHENTICATED", "UNAUTHENTICATED");
  }
  const passage = req.body as { path: string; value: string };
  await updateLegalDraft(...parseDraft(req), passage, req.user.sub);
  res.status(204).send();
}
