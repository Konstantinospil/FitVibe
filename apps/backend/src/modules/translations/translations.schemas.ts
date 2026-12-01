import { z } from "zod";
import { TRANSLATION_KEY_PAGE_LIMITS } from "./translations.constants.js";

export const SupportedLanguageSchema = z.string().min(2).max(10);
export const TranslationNamespaceSchema = z.string().min(1).max(50);

export const GetTranslationsParamsSchema = z.object({
  language: SupportedLanguageSchema,
});

export const GetTranslationsQuerySchema = z.object({
  namespace: TranslationNamespaceSchema.optional(),
});

export const CreateTranslationSchema = z.object({
  namespace: TranslationNamespaceSchema,
  key_path: z.string().min(1).max(500),
  language: SupportedLanguageSchema,
  value: z.string().min(1),
});

export const UpdateTranslationSchema = z.object({
  value: z.string().min(1),
});

export const BulkUpdateTranslationSchema = z.object({
  namespace: TranslationNamespaceSchema,
  key_path: z.string().min(1).max(500),
  translations: z.record(SupportedLanguageSchema, z.string().min(1)),
});

/**
 * A boolean query flag: absent or empty means unset, "false" or "0" means false,
 * and any other value means true.
 */
const QueryFlagSchema = z.preprocess((val) => {
  if (val === undefined || val === null || val === "") {
    return undefined;
  }
  if (typeof val === "boolean") {
    return val;
  }
  if (typeof val === "string") {
    const lower = val.toLowerCase();
    return !(lower === "false" || lower === "0");
  }
  return undefined;
}, z.boolean().optional());

export const ListTranslationsQuerySchema = z.object({
  language: SupportedLanguageSchema.optional(),
  namespace: TranslationNamespaceSchema.optional(),
  search: z.string().optional(),
  keyPath: z.string().optional(),
  // false shows all rows (including deleted); unset or true shows only active rows
  activeOnly: QueryFlagSchema,
  limit: z.coerce.number().int().min(1).max(1000).optional(),
  offset: z.coerce.number().int().min(0).optional(),
});

/** GET /translations/keys: one page of translation keys, each with its active rows. */
export const ListTranslationKeysQuerySchema = z.object({
  namespace: TranslationNamespaceSchema.optional(),
  search: z.string().optional(),
  keyPath: z.string().optional(),
  // Only keys with an active translation in this language
  language: SupportedLanguageSchema.optional(),
  // Only keys missing an active translation in a language other keys have
  incompleteOnly: QueryFlagSchema,
  limit: z.coerce.number().int().min(1).max(TRANSLATION_KEY_PAGE_LIMITS.max).optional(),
  offset: z.coerce.number().int().min(0).optional(),
});

export const TranslationParamsSchema = z.object({
  language: SupportedLanguageSchema,
  namespace: TranslationNamespaceSchema,
  keyPath: z.string().min(1),
});
