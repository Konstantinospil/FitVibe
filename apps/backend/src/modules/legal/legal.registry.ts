import { APP_LANGUAGES } from "../../config/languages.js";

export type LegalUserAction = "none" | "acknowledge" | "accept" | "renew_consent";

interface LegalDocumentDefinition {
  allowedActions: readonly LegalUserAction[];
}

export const LEGAL_DOCUMENT_REGISTRY = {
  terms: {
    allowedActions: ["none", "accept"],
  },
  privacy: {
    allowedActions: ["none", "acknowledge", "accept", "renew_consent"],
  },
  cookie: {
    allowedActions: ["none", "renew_consent"],
  },
} as const satisfies Record<string, LegalDocumentDefinition>;

export type LegalDocumentType = keyof typeof LEGAL_DOCUMENT_REGISTRY;

export const SUPPORTED_LEGAL_LANGUAGES = APP_LANGUAGES;

export type SupportedLegalLanguage = (typeof SUPPORTED_LEGAL_LANGUAGES)[number];

export const LEGAL_DOCUMENT_TYPES = Object.keys(LEGAL_DOCUMENT_REGISTRY) as LegalDocumentType[];

export function isLegalDocumentType(value: string): value is LegalDocumentType {
  return Object.hasOwn(LEGAL_DOCUMENT_REGISTRY, value);
}

export function toSupportedLegalLanguage(value: string): SupportedLegalLanguage | null {
  return SUPPORTED_LEGAL_LANGUAGES.find((language) => language === value) ?? null;
}

export function getLegalDocumentDefinition(
  documentType: LegalDocumentType,
): LegalDocumentDefinition {
  return LEGAL_DOCUMENT_REGISTRY[documentType];
}
