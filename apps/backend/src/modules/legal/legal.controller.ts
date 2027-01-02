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
  restructureLegalDraft,
  undoLegalDraftChange,
  updateLegalDraft,
} from "./legal.service.js";
import type { LegalStructureChange } from "./legal.structure.js";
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
  res.json(await getLegalDraft(...parseDraft(req)));
}

function signedInUser(req: Request): string {
  if (!req.user?.sub) {
    throw new HttpError(401, "UNAUTHENTICATED", "UNAUTHENTICATED");
  }
  return req.user.sub;
}

export async function updateLegalDraftHandler(req: Request, res: Response): Promise<void> {
  const userId = signedInUser(req);
  const passage = req.body as { path: string; value: string; revision: number };
  await updateLegalDraft(...parseDraft(req), passage, userId);
  res.status(204).send();
}

export async function restructureLegalDraftHandler(req: Request, res: Response): Promise<void> {
  const userId = signedInUser(req);
  const documentType = parseDocumentType(readRouteParam(req.params.documentType, "documentType"));
  const change = req.body as LegalStructureChange & { revision: number };
  res.json(await restructureLegalDraft(documentType, change, userId));
}

export async function undoLegalDraftHandler(req: Request, res: Response): Promise<void> {
  const userId = signedInUser(req);
  const documentType = parseDocumentType(readRouteParam(req.params.documentType, "documentType"));
  const { revision } = req.body as { revision: number };
  await undoLegalDraftChange(documentType, revision, userId);
  res.status(204).send();
}
