import type React from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { InputControl, SelectControl } from "@fitvibe/ui";
import { ConfirmDialog } from "../../components/ConfirmDialog";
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
import { legalApi, type LegalDocumentType, type LegalStructureChange } from "../../services/api";
import DraftNodes from "./DraftNodes";
import { languageName } from "./languageName";
import { useLegalError } from "./legalError";
import { PassageForm } from "./PassageForm";

const DOCUMENTS: LegalDocumentType[] = ["terms", "privacy", "cookie"];

const LegalTexts: React.FC = () => {
  const t = useUiText();
  const locale = useBackofficeLocale();
  const [documentType, setDocumentType] = useState<LegalDocumentType>("terms");
  const [language, setLanguage] = useState<BackofficeLocale>(locale);
  const [search, setSearch] = useState("");
  const [unsaved, setUnsaved] = useState<ReadonlySet<string>>(new Set());
  const [removal, setRemoval] = useState<{ change: LegalStructureChange; part: string }>();
  const partsRef = useRef<HTMLDivElement>(null);
  /** Where the last changed part is now; empty after a removal. */
  const continueAt = useRef<string | undefined>(undefined);
  const undoRef = useRef<HTMLButtonElement>(null);
  const queryClient = useQueryClient();
  const errorText = useLegalError();
  const { data: draft, isError } = useQuery({
    queryKey: ["legal", "draft", documentType, language],
    queryFn: () => legalApi.draft(documentType, language),
  });
  const onUnsaved = useCallback((path: string, isUnsaved: boolean) => {
    setUnsaved((paths) => {
      if (paths.has(path) === isUnsaved) {
        return paths;
      }
      const next = new Set(paths);
      if (isUnsaved) {
        next.add(path);
      } else {
        next.delete(path);
      }
      return next;
    });
  }, []);
  const structure = useMutation({
    mutationFn: async (change: LegalStructureChange | "undo") => {
      const revision = draft?.revision ?? 0;
      if (change === "undo") {
        await legalApi.undoDraftChange(documentType, revision);
        return "";
      }
      return legalApi.restructureDraft(documentType, { ...change, revision });
    },
    onSettled: async (path) => {
      continueAt.current = path;
      await queryClient.invalidateQueries({ queryKey: ["legal"] });
    },
  });
  const locked = unsaved.size > 0 || structure.isPending;
  // Once the new state is on the page, go on where the part is now.
  useEffect(() => {
    const path = continueAt.current;
    if (locked || path === undefined) {
      return;
    }
    continueAt.current = undefined;
    const part = path
      ? partsRef.current?.querySelector<HTMLElement>(`[data-legal-path="${path}"] textarea`)
      : undefined;
    (part ?? undoRef.current)?.focus();
  }, [locked]);
  const { data: values } = useQuery({
    queryKey: ["legal", "parameters"],
    queryFn: legalApi.parameters,
  });
  const wanted = search.trim().toLowerCase();
  const context = { documentType, language, revision: draft?.revision ?? 0, onUnsaved };
  const labels = (draft?.labels ?? []).filter(({ path, value }) =>
    `${path} ${value}`.toLowerCase().includes(wanted),
  );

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
                  {draft?.missing[code]
                    ? t("legal.languageMissing", {
                        language: languageName(code, locale),
                        count: draft.missing[code],
                      })
                    : languageName(code, locale)}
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
        {draft === undefined ? (
          <p role={isError ? "alert" : "status"}>
            {t(isError ? "legal.loadFailed" : "common.loading")}
          </p>
        ) : (
          <>
            <div className="grid grid--gap-xs">
              <p>{t("legal.structureHelp")}</p>
              {unsaved.size > 0 ? <p role="status">{t("legal.saveTextsFirst")}</p> : null}
              {structure.isError ? (
                <p role="alert">{errorText(structure.error, "legal.saveFailed")}</p>
              ) : null}
              <div className="flex flex--wrap flex--gap-sm">
                <Button
                  ref={undoRef}
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={!draft.canUndo || locked}
                  onClick={() => structure.mutate("undo")}
                >
                  {t("legal.undoChange")}
                </Button>
              </div>
            </div>
            <div ref={partsRef} className="grid grid--gap-lg">
              <DraftNodes
                nodes={draft.nodes}
                wanted={wanted}
                draft={context}
                arranging={{
                  disabled: locked,
                  onArrange: (change, part) =>
                    change.action === "remove"
                      ? setRemoval({ change, part })
                      : structure.mutate(change),
                }}
              />
            </div>
            {labels.length > 0 ? (
              <details>
                <summary>{t("legal.appLabels")}</summary>
                <div className="grid grid--gap-md">
                  <p>{t("legal.appLabelsHelp")}</p>
                  {labels.map((passage) => (
                    <PassageForm
                      key={`${documentType} ${language} ${passage.path} ${passage.value}`}
                      draft={context}
                      passage={passage}
                      label={passage.path}
                    />
                  ))}
                </div>
              </details>
            ) : null}
          </>
        )}
        {removal ? (
          <ConfirmDialog
            title={t("legal.removeTitle", { part: removal.part })}
            description={t("legal.removeHelp")}
            confirmLabel={t("legal.removePart")}
            onCancel={() => setRemoval(undefined)}
            onConfirm={() => {
              setRemoval(undefined);
              structure.mutate(removal.change);
            }}
          />
        ) : null}
      </CardContent>
    </Card>
  );
};

export default LegalTexts;
