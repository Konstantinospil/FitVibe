import crypto from "node:crypto";
import type { Knex } from "knex";
import { HttpError } from "../../utils/http.js";
import { insertAudit } from "../common/audit.util.js";
import { getParameters } from "../parameters/parameters.runtime.js";
import { loadAuthoringDocument } from "./legal.authoring.js";
import {
  alignStructure,
  allowsChange,
  changeStructure,
  changeText,
  documentPart,
  findNode,
  isDocumentKey,
  missingTexts,
  replaceDocumentPart,
  toDraftNodes,
  type LegalDraftNode,
  type LegalStructureChange,
  type LegalTexts,
} from "./legal.structure.js";
import { listPassages, putInValues, unknownTokens, type LegalTextPassage } from "./legal.texts.js";
import {
  getLegalDocumentDefinition,
  LEGAL_DOCUMENT_TYPES,
  SUPPORTED_LEGAL_LANGUAGES,
  toSupportedLegalLanguage,
} from "./legal.registry.js";
import type { SupportedLegalLanguage } from "./legal.registry.js";
import {
  deleteDraftRevision,
  getActiveLegalTranslationRows,
  getCurrentLegalVersion,
  getLatestAcceptanceForDocument,
  getLatestDraftRevisions,
  getLatestRequiredLegalVersion,
  getLegalSnapshot,
  getLegalVersionById,
  getVersionStringsByPrefix,
  insertDraftRevision,
  insertLegalSnapshot,
  insertLegalVersion,
  listLegalVersions,
  listSnapshotHashes,
  listSnapshotLanguages,
  lockLegalDocument,
  recordLegalAcceptance,
  revokeLegalAcceptances,
  saveLegalTranslation,
  withLegalTransaction,
} from "./legal.repository.js";
import type {
  LegalChangeClass,
  LegalDocumentContent,
  LegalDocumentType,
  LegalDocumentVersionRow,
  LegalUserAction,
  PublishLegalDocumentInput,
  PublishedLegalDocument,
} from "./legal.types.js";

function assertPublicationPolicy(
  documentType: LegalDocumentType,
  changeClass: Exclude<LegalChangeClass, "legacy">,
  userAction: LegalUserAction,
): void {
  const definition = getLegalDocumentDefinition(documentType);
  if (!(definition.allowedActions as readonly LegalUserAction[]).includes(userAction)) {
    throw new HttpError(400, "LEGAL_ACTION_INVALID", "Invalid user action for legal document");
  }
  if (changeClass === "editorial" && userAction !== "none") {
    throw new HttpError(
      400,
      "LEGAL_EDITORIAL_ACTION_INVALID",
      "Editorial changes cannot require renewed user action",
    );
  }
  if (changeClass === "material" && userAction === "none") {
    throw new HttpError(
      400,
      "LEGAL_MATERIAL_ACTION_REQUIRED",
      "Material changes must define the required user action",
    );
  }
}

function normalizeEffectiveAt(value?: string): string {
  if (!value) {
    return new Date().toISOString();
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    throw new HttpError(400, "LEGAL_EFFECTIVE_AT_INVALID", "Invalid effective date");
  }
  return parsed.toISOString();
}

function setNestedValue(
  target: Record<string, unknown>,
  pathParts: string[],
  value: unknown,
): void {
  let current = target;
  for (let index = 0; index < pathParts.length - 1; index += 1) {
    const key = pathParts[index];
    const existing = current[key];
    // A list is addressed by position, for example `items.0`.
    if (!existing || typeof existing !== "object") {
      current[key] = {};
    }
    current = current[key] as Record<string, unknown>;
  }
  current[pathParts[pathParts.length - 1]] = value;
}

function cloneDocument(value: Record<string, unknown>): Record<string, unknown> {
  return JSON.parse(JSON.stringify(value)) as Record<string, unknown>;
}

function buildSnapshots(
  documentType: LegalDocumentType,
  rows: Array<{ language: string; key_path: string; value: string }>,
): Map<SupportedLegalLanguage, Record<string, unknown>> {
  const normalizedRows = rows.map((row) => {
    const language = toSupportedLegalLanguage(row.language);
    if (!language) {
      throw new HttpError(
        409,
        "LEGAL_LANGUAGE_UNSUPPORTED",
        "Cannot publish legal content for an unsupported language",
      );
    }
    return { ...row, language };
  });
  const languages = new Set<SupportedLegalLanguage>(SUPPORTED_LEGAL_LANGUAGES);
  const snapshots = new Map<SupportedLegalLanguage, Record<string, unknown>>();

  for (const language of languages) {
    const base = loadAuthoringDocument(documentType, language);
    if (base) {
      snapshots.set(language, cloneDocument(base));
    }
  }

  for (const row of normalizedRows) {
    const content = snapshots.get(row.language) ?? {};
    const prefix = `${documentType}.`;
    const relativePath = row.key_path.startsWith(prefix)
      ? row.key_path.slice(prefix.length)
      : row.key_path;
    const keys = relativePath.split(".").filter(Boolean);
    if (keys.length === 0) {
      continue;
    }
    setNestedValue(content, keys, row.value);
    snapshots.set(row.language, content);
  }
  return snapshots;
}

/** The texts as readers see them, with the values that apply at that moment. */
function withValues(
  drafts: Map<SupportedLegalLanguage, Record<string, unknown>>,
  at: Date,
): Map<SupportedLegalLanguage, Record<string, unknown>> {
  const values = getParameters(at);
  return new Map(
    [...drafts].map(([language, content]) => [language, putInValues(content, values, language)]),
  );
}

function hashSnapshot(content: Record<string, unknown>): string {
  return crypto.createHash("sha256").update(JSON.stringify(content)).digest("hex");
}

function nextVersion(prefix: string, existing: string[]): string {
  let highest = 0;
  for (const version of existing) {
    const match = new RegExp(`^${prefix}\\.(\\d+)$`).exec(version);
    if (match) {
      highest = Math.max(highest, Number(match[1]));
    }
  }
  return `${prefix}.${highest + 1}`;
}

export async function publishLegalDocument(
  input: PublishLegalDocumentInput,
  publishedBy: string,
): Promise<PublishedLegalDocument> {
  assertPublicationPolicy(input.documentType, input.changeClass, input.userAction);
  const effectiveAt = normalizeEffectiveAt(input.effectiveAt);
  const publishedAt = new Date().toISOString();

  const publication = await withLegalTransaction(async (trx) => {
    await lockLegalDocument(input.documentType, trx);

    const { drafts, revision, rowCount } = await loadDrafts(input.documentType, trx);
    if (rowCount === 0 && revision === UNCHANGED_REVISION) {
      throw new HttpError(
        409,
        "LEGAL_TRANSLATIONS_EMPTY",
        "Cannot publish a legal document without active translations",
      );
    }
    for (const [language, content] of drafts) {
      const [missing] = missingTexts(toDraftNodes(documentPart(content)));
      if (missing !== undefined) {
        throw new HttpError(409, "LEGAL_TEXT_MISSING", `Empty text ${missing} (${language})`, {
          language,
          path: missing,
        });
      }
    }
    const unknown = [...drafts.values()].flatMap((content) =>
      listPassages(content).flatMap(({ value }) => unknownTokens(value)),
    );
    if (unknown.length > 0) {
      throw new HttpError(409, "LEGAL_TEXT_UNKNOWN_VALUE", `Unknown value ${unknown[0]}`);
    }
    const snapshots = withValues(drafts, new Date(effectiveAt));
    if (snapshots.size === 0) {
      throw new HttpError(
        409,
        "LEGAL_SNAPSHOT_EMPTY",
        "Cannot publish an empty legal document snapshot",
      );
    }

    const prefix = publishedAt.slice(0, 10);
    const existing = await getVersionStringsByPrefix(input.documentType, prefix, trx);
    const version = nextVersion(prefix, existing);

    const created = await insertLegalVersion(
      {
        document_type: input.documentType,
        version,
        change_class: input.changeClass,
        user_action: input.userAction,
        effective_at: effectiveAt,
        published_at: publishedAt,
        published_by: publishedBy,
        source: "backoffice",
      },
      trx,
    );

    for (const [language, content] of snapshots.entries()) {
      await insertLegalSnapshot(
        {
          version_id: created.id,
          language,
          content,
          content_hash: hashSnapshot(content),
        },
        trx,
      );
    }

    return { created, languages: [...snapshots.keys()].sort() };
  });

  await insertAudit({
    actorUserId: publishedBy,
    entityType: "legal_document_version",
    action: "publish",
    entityId: publication.created.id,
    outcome: "success",
    metadata: {
      documentType: publication.created.document_type,
      version: publication.created.version,
      changeClass: publication.created.change_class,
      userAction: publication.created.user_action,
      effectiveAt: publication.created.effective_at,
      languages: publication.languages,
    },
  });

  return {
    id: publication.created.id,
    documentType: publication.created.document_type,
    version: publication.created.version,
    changeClass: publication.created.change_class,
    userAction: publication.created.user_action,
    effectiveAt: publication.created.effective_at,
    publishedAt: publication.created.published_at,
    publishedBy: publication.created.published_by,
    languages: publication.languages,
  };
}

function authoredContent(
  documentType: LegalDocumentType,
  requested: string,
): Record<string, unknown> | null {
  const language = toSupportedLegalLanguage(requested) ?? "en";
  const authored = loadAuthoringDocument(documentType, language);
  return authored && putInValues(authored, getParameters(), language);
}

/** The revision of a draft that nobody has changed in the Backoffice yet. */
const UNCHANGED_REVISION = 0;

interface LoadedDrafts {
  revision: number;
  canUndo: boolean;
  /** Everything a publication holds: the document and the labels that share its file. */
  drafts: Map<SupportedLegalLanguage, Record<string, unknown>>;
  /** The document alone, with the same structure in every language. */
  documents: LegalTexts<SupportedLegalLanguage>;
  rowCount: number;
}

/**
 * A draft starts from the text that came with the app and the translations. The first
 * change in the Backoffice copies it, and from then on the copy is the draft (ADR-086).
 */
async function loadDrafts(
  documentType: LegalDocumentType,
  trx?: Knex.Transaction,
): Promise<LoadedDrafts> {
  const [rows, [current, previous]] = await Promise.all([
    getActiveLegalTranslationRows(documentType, trx),
    getLatestDraftRevisions(documentType, trx),
  ]);
  const authored = buildSnapshots(documentType, rows);
  const documents = alignStructure(
    current?.content ??
      (Object.fromEntries(
        [...authored].map(([language, content]) => [language, documentPart(content)]),
      ) as LegalTexts<SupportedLegalLanguage>),
  );
  return {
    revision: current ? Number(current.id) : UNCHANGED_REVISION,
    canUndo: previous !== undefined,
    drafts: new Map(
      [...authored].map(([language, content]) => [
        language,
        replaceDocumentPart(content, documents[language]),
      ]),
    ),
    documents,
    rowCount: rows.length,
  };
}

export interface LegalDraft {
  /** Sent back with a change, so nobody overwrites the work of someone else. */
  revision: number;
  canUndo: boolean;
  nodes: LegalDraftNode[];
  /** Texts of the app in the same file; the app shows a change without a publication. */
  labels: LegalTextPassage[];
  /** How many texts are still empty, per language that has any. */
  missing: Partial<Record<SupportedLegalLanguage, number>>;
}

/** A draft in one language, with the names of the values it quotes. */
export async function getLegalDraft(
  documentType: LegalDocumentType,
  language: SupportedLegalLanguage,
): Promise<LegalDraft> {
  const { revision, canUndo, documents, drafts } = await loadDrafts(documentType);
  const labels = Object.entries(drafts.get(language) ?? {}).filter(([key]) => !isDocumentKey(key));
  return {
    revision,
    canUndo,
    nodes: toDraftNodes(documents[language]),
    labels: listPassages(Object.fromEntries(labels)),
    missing: Object.fromEntries(
      Object.entries(documents)
        .map(([code, document]) => [code, missingTexts(toDraftNodes(document)).length] as const)
        .filter(([, count]) => count > 0),
    ),
  };
}

function assertCurrentRevision(expected: number, actual: number): void {
  if (expected !== actual) {
    throw new HttpError(409, "LEGAL_DRAFT_CHANGED", "Someone else changed the draft");
  }
}

interface DraftChange<T> {
  result: T;
  /** The new draft; left out when nothing in the document changed. */
  documents?: LegalTexts<SupportedLegalLanguage>;
}

/** Runs one change of a draft alone, from the revision that the person saw. */
async function changeDraft<T>(
  documentType: LegalDocumentType,
  revision: number,
  userId: string,
  change: (loaded: LoadedDrafts, trx: Knex.Transaction) => DraftChange<T> | Promise<DraftChange<T>>,
): Promise<T> {
  return withLegalTransaction(async (trx) => {
    await lockLegalDocument(documentType, trx);
    const loaded = await loadDrafts(documentType, trx);
    assertCurrentRevision(revision, loaded.revision);
    const { result, documents } = await change(loaded, trx);
    if (documents) {
      const row = { document_type: documentType, created_by: userId };
      if (loaded.revision === UNCHANGED_REVISION) {
        await insertDraftRevision({ ...row, content: loaded.documents }, trx);
      }
      await insertDraftRevision({ ...row, content: documents }, trx);
    }
    return result;
  });
}

const textNotFound = () =>
  new HttpError(404, "LEGAL_TEXT_NOT_FOUND", "The document has no such passage");

/** Saves one passage of a draft. Readers see it only after the next publication. */
export async function updateLegalDraft(
  documentType: LegalDocumentType,
  language: SupportedLegalLanguage,
  { revision, ...passage }: LegalTextPassage & { revision: number },
  userId: string,
): Promise<void> {
  const [unknown] = unknownTokens(passage.value);
  if (unknown !== undefined) {
    throw new HttpError(400, "LEGAL_TEXT_UNKNOWN_VALUE", `Unknown value ${unknown}`, {
      name: unknown,
    });
  }
  const oldValue = await changeDraft(
    documentType,
    revision,
    userId,
    async ({ documents, drafts }, trx) => {
      const document = documents[language];
      const existing = findNode(toDraftNodes(document), passage.path)?.value;
      if (existing !== undefined) {
        const changed = changeText(document, passage.path, passage.value);
        return { result: existing, documents: { ...documents, [language]: changed } };
      }
      const label = isDocumentKey(passage.path.split(".")[0])
        ? undefined
        : listPassages(drafts.get(language)).find(({ path }) => path === passage.path);
      if (!label) {
        throw textNotFound();
      }
      await saveLegalTranslation(documentType, language, passage.path, passage.value, userId, trx);
      return { result: label.value };
    },
  );
  await insertAudit({
    actorUserId: userId,
    entityType: "legal_document_draft",
    action: "update",
    entityId: userId,
    metadata: {
      documentType,
      language,
      path: passage.path,
      oldValue,
      newValue: passage.value,
    },
  });
}

/** Adds, removes or moves a part of a draft in every language, and says where it is now. */
export async function restructureLegalDraft(
  documentType: LegalDocumentType,
  { revision, ...change }: LegalStructureChange & { revision: number },
  userId: string,
): Promise<{ path: string }> {
  const { removed, path } = await changeDraft(documentType, revision, userId, ({ documents }) => {
    const texts = Object.entries(documents).map(
      ([language, document]) => [language, findNode(toDraftNodes(document), change.path)] as const,
    );
    const [, node] = texts[0];
    if (!node) {
      throw textNotFound();
    }
    if (!allowsChange(node, change)) {
      throw new HttpError(409, "LEGAL_STRUCTURE_INVALID", "This part can't be changed like that");
    }
    const changed = changeStructure(documents, change);
    const removed = Object.fromEntries(
      texts.map(([language, part]) => [language, part ? listNodeTexts(part) : []]),
    );
    return { documents: changed.texts, result: { removed, path: changed.path } };
  });
  await insertAudit({
    actorUserId: userId,
    entityType: "legal_document_draft",
    action: "restructure",
    entityId: userId,
    metadata: { documentType, ...change, ...(change.action === "remove" ? { removed } : {}) },
  });
  return { path };
}

const listNodeTexts = (node: LegalDraftNode): string[] =>
  node.value === undefined ? (node.children ?? []).flatMap(listNodeTexts) : [node.value];

/** Takes back the last change of a draft, also one made before a publication. */
export async function undoLegalDraftChange(
  documentType: LegalDocumentType,
  revision: number,
  userId: string,
): Promise<void> {
  await changeDraft(documentType, revision, userId, async ({ canUndo }, trx) => {
    if (!canUndo) {
      throw new HttpError(409, "LEGAL_NOTHING_TO_UNDO", "The draft has no change to undo");
    }
    await deleteDraftRevision(String(revision), trx);
    return { result: undefined };
  });
  await insertAudit({
    actorUserId: userId,
    entityType: "legal_document_draft",
    action: "undo",
    entityId: userId,
    metadata: { documentType },
  });
}

/** Which documents would read differently if they were published now. */
export async function getUnpublishedChanges(): Promise<Record<LegalDocumentType, boolean>> {
  const entries = await Promise.all(
    LEGAL_DOCUMENT_TYPES.map(async (documentType) => {
      const [latest] = await listLegalVersions(documentType);
      const texts = withValues((await loadDrafts(documentType)).drafts, new Date());
      const published = latest ? await listSnapshotHashes(latest.id) : new Map<string, string>();
      const changed = [...texts].some(
        ([language, content]) => published.get(language) !== hashSnapshot(content),
      );
      return [documentType, changed] as const;
    }),
  );
  return Object.fromEntries(entries) as Record<LegalDocumentType, boolean>;
}

export async function getCurrentLegalPublication(
  documentType: LegalDocumentType,
): Promise<LegalDocumentVersionRow> {
  const version = await getCurrentLegalVersion(documentType);
  if (!version) {
    throw new HttpError(
      503,
      "LEGAL_VERSION_UNAVAILABLE",
      "No effective legal version is published",
    );
  }
  return version;
}

export async function getCurrentLegalVersions(): Promise<Record<LegalDocumentType, string>> {
  const entries = await Promise.all(
    LEGAL_DOCUMENT_TYPES.map(async (documentType) => {
      const publication = await getCurrentLegalPublication(documentType);
      return [documentType, publication.version] as const;
    }),
  );
  return Object.fromEntries(entries) as Record<LegalDocumentType, string>;
}

export async function getCurrentLegalDocument(
  documentType: LegalDocumentType,
  language: string,
): Promise<LegalDocumentContent> {
  const publication = await getCurrentLegalPublication(documentType);
  const requested = await getLegalSnapshot(publication.id, language);
  const fallback =
    requested ?? (language === "en" ? null : await getLegalSnapshot(publication.id, "en"));
  // Versions from before the snapshots (ADR-032) show the text that came with the app.
  const content = fallback?.content ?? authoredContent(documentType, language);
  return {
    documentType,
    version: publication.version,
    changeClass: publication.change_class,
    userAction: publication.user_action,
    effectiveAt: publication.effective_at,
    publishedAt: publication.published_at,
    language: fallback?.language ?? language,
    content,
    legacyWithoutSnapshot: fallback === null,
  };
}

export async function listLegalPublications(
  documentType?: LegalDocumentType,
): Promise<PublishedLegalDocument[]> {
  const versions = await listLegalVersions(documentType);
  return Promise.all(
    versions.map(async (version) => ({
      id: version.id,
      documentType: version.document_type,
      version: version.version,
      changeClass: version.change_class,
      userAction: version.user_action,
      effectiveAt: version.effective_at,
      publishedAt: version.published_at,
      publishedBy: version.published_by,
      languages: await listSnapshotLanguages(version.id),
    })),
  );
}

export async function legalVersionSatisfiesCurrentRequirement(
  documentType: LegalDocumentType,
  versionId: string | null | undefined,
): Promise<boolean> {
  if (!versionId) {
    return false;
  }
  const [version, required] = await Promise.all([
    getLegalVersionById(versionId),
    getLatestRequiredLegalVersion(documentType),
  ]);
  if (!version || version.document_type !== documentType) {
    return false;
  }
  if (!required) {
    return true;
  }

  const versionEffectiveAt = new Date(version.effective_at).getTime();
  const requiredEffectiveAt = new Date(required.effective_at).getTime();
  return (
    versionEffectiveAt > requiredEffectiveAt ||
    (versionEffectiveAt === requiredEffectiveAt &&
      new Date(version.published_at).getTime() >= new Date(required.published_at).getTime())
  );
}

export async function getLegalActionStatus(
  userId: string,
  documentType: LegalDocumentType,
): Promise<{
  currentVersion: string;
  requiredVersion: string | null;
  acceptedVersion: string | null;
  acceptedAt: string | null;
  requiredAction: LegalUserAction;
  needsAction: boolean;
}> {
  const [current, required, latestAcceptance] = await Promise.all([
    getCurrentLegalPublication(documentType),
    getLatestRequiredLegalVersion(documentType),
    getLatestAcceptanceForDocument(userId, documentType),
  ]);

  if (!required) {
    return {
      currentVersion: current.version,
      requiredVersion: null,
      acceptedVersion: latestAcceptance?.version ?? null,
      acceptedAt: latestAcceptance?.accepted_at ?? null,
      requiredAction: "none",
      needsAction: false,
    };
  }

  const latestAcceptedEffectiveAt = latestAcceptance
    ? new Date(latestAcceptance.version_effective_at).getTime()
    : Number.NEGATIVE_INFINITY;
  const requiredEffectiveAt = new Date(required.effective_at).getTime();

  const acceptedRequiredOrNewer =
    latestAcceptedEffectiveAt > requiredEffectiveAt ||
    (latestAcceptedEffectiveAt === requiredEffectiveAt &&
      latestAcceptance !== null &&
      new Date(latestAcceptance.version_published_at).getTime() >=
        new Date(required.published_at).getTime());

  return {
    currentVersion: current.version,
    requiredVersion: required.version,
    acceptedVersion: latestAcceptance?.version ?? null,
    acceptedAt: latestAcceptance?.accepted_at ?? null,
    requiredAction: required.user_action,
    needsAction: !acceptedRequiredOrNewer,
  };
}

export async function acceptLegalDocumentVersion(
  userId: string,
  versionId: string,
  source = "application",
  trx?: Knex.Transaction,
): Promise<LegalDocumentVersionRow> {
  const version = await getLegalVersionById(versionId, trx);
  if (!version) {
    throw new HttpError(404, "LEGAL_VERSION_NOT_FOUND", "Legal version not found");
  }
  const action: Exclude<LegalUserAction, "none"> =
    version.user_action === "none"
      ? version.document_type === "cookie"
        ? "renew_consent"
        : version.document_type === "privacy"
          ? "acknowledge"
          : "accept"
      : version.user_action;
  await recordLegalAcceptance(userId, version.id, action, new Date().toISOString(), source, trx);
  return version;
}

export async function acceptCurrentLegalDocument(
  userId: string,
  documentType: LegalDocumentType,
  source = "application",
): Promise<LegalDocumentVersionRow> {
  const version = await getCurrentLegalPublication(documentType);
  const action: Exclude<LegalUserAction, "none"> =
    version.user_action === "none"
      ? documentType === "cookie"
        ? "renew_consent"
        : documentType === "privacy"
          ? "acknowledge"
          : "accept"
      : version.user_action;
  await recordLegalAcceptance(userId, version.id, action, new Date().toISOString(), source);
  return version;
}

export async function revokeLegalDocumentAcceptances(
  userId: string,
  documentType: LegalDocumentType,
  revokedAt = new Date().toISOString(),
  trx?: Knex.Transaction,
): Promise<void> {
  await revokeLegalAcceptances(userId, documentType, revokedAt, trx);
}
