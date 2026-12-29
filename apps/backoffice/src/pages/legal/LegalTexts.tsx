import type React from "react";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { InputControl, SelectControl, TextareaControl } from "@fitvibe/ui";
import { Button } from "../../components/ui/Button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "../../components/ui/Card";
import {
  BACKOFFICE_LOCALES,
  useBackofficeLocale,
  useUiText,
  type BackofficeLocale,
} from "../../i18n/ui";
import {
  apiErrorCode,
  legalApi,
  type LegalDocumentType,
  type LegalPassage,
} from "../../services/api";

const DOCUMENTS: LegalDocumentType[] = ["terms", "privacy", "cookie"];
const PASSAGE_MAX_LENGTH = 10_000;
const CHARACTERS_PER_ROW = 90;

/** One passage. Keyed by its saved text, so it starts again from what the server holds. */
const PassageForm: React.FC<{
  documentType: LegalDocumentType;
  language: string;
  passage: LegalPassage;
}> = ({ documentType, language, passage }) => {
  const t = useUiText();
  const queryClient = useQueryClient();
  const [value, setValue] = useState(passage.value);
  const save = useMutation({
    mutationFn: () => legalApi.updateDraft(documentType, language, { path: passage.path, value }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["legal"] }),
  });

  return (
    <form
      className="grid grid--gap-xs"
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate();
      }}
    >
      <label className="grid grid--gap-xs">
        <span className="text-secondary text-08">{passage.path}</span>
        <TextareaControl
          rows={Math.ceil(value.length / CHARACTERS_PER_ROW) || 1}
          required
          maxLength={PASSAGE_MAX_LENGTH}
          lang={language}
          value={value}
          onChange={(event) => setValue(event.target.value)}
        />
      </label>
      {save.isError ? (
        <p role="alert">
          {t(
            apiErrorCode(save.error) === "LEGAL_TEXT_UNKNOWN_VALUE"
              ? "legal.error.LEGAL_TEXT_UNKNOWN_VALUE"
              : "legal.saveFailed",
          )}
        </p>
      ) : null}
      {value !== passage.value ? (
        <div className="flex flex--gap-sm">
          <Button type="submit" size="sm" isLoading={save.isPending} disabled={!value.trim()}>
            {t("legal.saveDraft")}
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => setValue(passage.value)}>
            {t("common.cancel")}
          </Button>
        </div>
      ) : null}
    </form>
  );
};

const LegalTexts: React.FC = () => {
  const t = useUiText();
  const locale = useBackofficeLocale();
  const [documentType, setDocumentType] = useState<LegalDocumentType>("terms");
  const [language, setLanguage] = useState<BackofficeLocale>(locale);
  const [search, setSearch] = useState("");
  const { data: passages, isError } = useQuery({
    queryKey: ["legal", "draft", documentType, language],
    queryFn: () => legalApi.draft(documentType, language),
  });
  const { data: values } = useQuery({
    queryKey: ["legal", "parameters"],
    queryFn: legalApi.parameters,
  });
  const wanted = search.trim().toLowerCase();

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("legal.section.texts")}</CardTitle>
        <CardDescription>{t("legal.textsHelp")}</CardDescription>
      </CardHeader>
      <CardContent className="grid grid--gap-md">
        <div className="flex flex--wrap flex--gap-md">
          <label className="grid grid--gap-xs">
            <span>{t("legal.document")}</span>
            <SelectControl
              value={documentType}
              onChange={(event) => setDocumentType(event.target.value as LegalDocumentType)}
            >
              {DOCUMENTS.map((name) => (
                <option key={name} value={name}>
                  {t(`legal.document.${name}`)}
                </option>
              ))}
            </SelectControl>
          </label>
          <label className="grid grid--gap-xs">
            <span>{t("legal.language")}</span>
            <SelectControl
              value={language}
              onChange={(event) => setLanguage(event.target.value as BackofficeLocale)}
            >
              {BACKOFFICE_LOCALES.map((code) => (
                <option key={code} value={code}>
                  {new Intl.DisplayNames([locale], { type: "language" }).of(code)}
                </option>
              ))}
            </SelectControl>
          </label>
          <label className="grid grid--gap-xs">
            <span>{t("legal.searchText")}</span>
            <InputControl
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </label>
        </div>
        <details>
          <summary>{t("legal.quotableValues")}</summary>
          <p>{t("legal.quotableValuesHelp")}</p>
          <ul>
            {values?.parameters.map(({ key, token }) => (
              <li key={key}>
                <code>{`{{${token}}}`}</code> {t(`legal.parameter.${key}`)}
              </li>
            ))}
          </ul>
        </details>
        {passages === undefined ? (
          <p role={isError ? "alert" : "status"}>
            {t(isError ? "legal.loadFailed" : "common.loading")}
          </p>
        ) : (
          passages
            .filter(({ path, value }) => `${path} ${value}`.toLowerCase().includes(wanted))
            .map((passage) => (
              <PassageForm
                key={`${documentType} ${language} ${passage.path} ${passage.value}`}
                documentType={documentType}
                language={language}
                passage={passage}
              />
            ))
        )}
      </CardContent>
    </Card>
  );
};

export default LegalTexts;
