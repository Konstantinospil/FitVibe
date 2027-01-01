import type React from "react";
import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { TextareaControl } from "@fitvibe/ui";
import { Button } from "../../components/ui/Button";
import { useUiText } from "../../i18n/ui";
import { legalApi, type LegalDocumentType, type LegalPassage } from "../../services/api";
import { useLegalError } from "./legalError";

const PASSAGE_MAX_LENGTH = 10_000;
const CHARACTERS_PER_ROW = 90;

export interface DraftContext {
  documentType: LegalDocumentType;
  language: string;
  revision: number;
  /** Tells the page that a passage has, or no longer has, text that isn't saved. */
  onUnsaved: (path: string, unsaved: boolean) => void;
}

/** One passage. Keyed by its saved text, so it starts again from what the server holds. */
export const PassageForm: React.FC<{
  draft: DraftContext;
  passage: LegalPassage;
  label: string;
}> = ({ draft, passage, label }) => {
  const { documentType, language, revision, onUnsaved } = draft;
  const t = useUiText();
  const errorText = useLegalError();
  const queryClient = useQueryClient();
  const [value, setValue] = useState(passage.value);
  const unsaved = value !== passage.value;
  // Also after a refusal: the draft may have changed meanwhile.
  const reload = () => queryClient.invalidateQueries({ queryKey: ["legal"] });
  const save = useMutation({
    mutationFn: () =>
      legalApi.updateDraft(documentType, language, { path: passage.path, value, revision }),
    onSettled: reload,
  });

  useEffect(() => {
    onUnsaved(passage.path, unsaved);
    return () => onUnsaved(passage.path, false);
  }, [onUnsaved, passage.path, unsaved]);

  return (
    <form
      className="grid grid--gap-xs"
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate();
      }}
    >
      <label className="grid grid--gap-xs">
        <span className="text-secondary text-08">{label}</span>
        <TextareaControl
          rows={Math.ceil(value.length / CHARACTERS_PER_ROW) || 1}
          required
          maxLength={PASSAGE_MAX_LENGTH}
          lang={language}
          value={value}
          placeholder={t("legal.emptyText")}
          onChange={(event) => setValue(event.target.value)}
        />
      </label>
      {save.isError ? <p role="alert">{errorText(save.error, "legal.saveFailed")}</p> : null}
      {unsaved ? (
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
