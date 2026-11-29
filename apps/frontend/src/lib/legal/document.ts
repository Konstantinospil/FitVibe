import type { DehydratedState, QueryClient } from "@tanstack/react-query";
import type { i18n as I18n } from "i18next";
import { ensureLegalTranslationsLoaded } from "../../i18n/config";
import { getPublishedLegalDocument, type PublishedLegalDocumentContent } from "../../services/api";
import { readDehydratedStateFromDocument } from "../../ssr/dehydratedState";
import { takePrefetchedLegalDocument } from "../../utils/authenticatedPrefetch";

export type LegalDocumentType = "terms" | "privacy" | "cookie";

/** A published legal document, with the bundled text for legacy publications. */
export interface LoadedLegalDocument {
  publication: PublishedLegalDocumentContent;
  /** Set only when the publication has no stored content (legacy, pre-snapshot). */
  legacyContent: Record<string, unknown> | null;
}

/** The legal pages, by route path, whose document the server renders into the page. */
export const LEGAL_DOCUMENT_ROUTES: Readonly<Record<string, LegalDocumentType>> = {
  "/terms": "terms",
  "/privacy": "privacy",
  "/cookie": "cookie",
};

export const legalDocumentQueryKey = (documentType: LegalDocumentType, language: string) =>
  ["legal-document", documentType, language] as const;

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

/** Fetches the published document; legacy publications fall back to the bundled text. */
export async function loadLegalDocument(
  documentType: LegalDocumentType,
  language: string,
  i18n: I18n,
): Promise<LoadedLegalDocument> {
  const publication = await takePrefetchedLegalDocument(documentType, language, () =>
    getPublishedLegalDocument(documentType, language),
  );
  if (!publication.legacyWithoutSnapshot && publication.content) {
    return { publication, legacyContent: null };
  }
  await ensureLegalTranslationsLoaded();
  const bundle = i18n.getResourceBundle(language, "translation") as unknown;
  const legacyContent =
    isRecord(bundle) && isRecord(bundle[documentType]) ? bundle[documentType] : null;
  return { publication, legacyContent };
}

let documentState: DehydratedState | undefined;

/**
 * The page's server-rendered dehydrated state. Reading it removes its element,
 * so it is kept once found. Protected routes hydrate it into their query
 * client; public routes have no query client, so the legal page reads it here.
 */
function pageDehydratedState(): DehydratedState | undefined {
  if (documentState === undefined && typeof document !== "undefined") {
    documentState = readDehydratedStateFromDocument(document);
  }
  return documentState;
}

const sameKey = (a: readonly unknown[], b: readonly unknown[]) =>
  a.length === b.length && a.every((part, index) => part === b[index]);

/**
 * The document the server rendered into this page, if any, so the first
 * client render matches the server HTML and the text paints without waiting
 * for scripts and a fetch (it is the pages' largest contentful paint).
 */
export function initialLegalDocument(
  documentType: LegalDocumentType,
  language: string,
  queryClient: QueryClient | undefined,
): LoadedLegalDocument | undefined {
  const key = legalDocumentQueryKey(documentType, language);
  const cached = queryClient?.getQueryData<LoadedLegalDocument>(key);
  if (cached) {
    return cached;
  }
  if (queryClient) {
    return undefined;
  }
  const query = pageDehydratedState()?.queries.find((entry) => sameKey(entry.queryKey, key));
  return query?.state.status === "success" ? (query.state.data as LoadedLegalDocument) : undefined;
}
