import { useCallback } from "react";
import { useBackofficeLocale, useUiText } from "../../i18n/ui";
import { apiError } from "../../services/api";
import { languageName } from "./languageName";

const EXPLAINED = new Set([
  "LEGAL_TEXT_UNKNOWN_VALUE",
  "LEGAL_TEXT_MISSING",
  "LEGAL_DRAFT_CHANGED",
]);

/** Says why the server refused something, or `fallbackKey` where nobody can act on it. */
export function useLegalError(): (error: unknown, fallbackKey: string) => string {
  const t = useUiText();
  const locale = useBackofficeLocale();
  return useCallback(
    (error, fallbackKey) => {
      const { code, details } = apiError(error) ?? {};
      if (!code || !EXPLAINED.has(code)) {
        return t(fallbackKey);
      }
      const language = details?.language;
      return t(`legal.error.${code}`, {
        language: typeof language === "string" ? languageName(language, locale) : "",
      });
    },
    [t, locale],
  );
}
