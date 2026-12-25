import type React from "react";
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Button, InputControl, SelectControl } from "@fitvibe/ui";
import { FormActions, FormFeedback, FormStack } from "../composites/FormStack";
import { Modal } from "../composites/Modal";
import { TrackingConsentGate } from "./TrackingConsentGate";
import { TRAINING_DATA_CONFIG } from "../../config/trainingSurfaces";
import { CURRENT_USER_QUERY_KEY } from "../../lib/auth/useCurrentUserId";
import { MEASUREMENTS_QUERY_KEY } from "../../lib/measurements/queryKey";
import type { LoadUnit } from "../../lib/units/load";
import { apiErrorCode } from "../../services/httpApi";
import { importWeights } from "../../services/trackingApi";

const UNITS: readonly LoadUnit[] = ["kg", "lb"];

/** Problems with the whole file, each with its own text. */
const FILE_ERRORS: readonly string[] = [
  "WEIGHT_IMPORT_COLUMNS",
  "WEIGHT_IMPORT_EMPTY",
  "WEIGHT_IMPORT_TOO_LONG",
];
const TOO_LONG = "WEIGHT_IMPORT_TOO_LONG";

const WeightImportForm: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const [unit, setUnit] = useState<LoadUnit>("kg");
  const tooLong = (file?.size ?? 0) > TRAINING_DATA_CONFIG.weightImportMaxBytes;

  const load = useMutation({
    mutationFn: async (save: boolean) => ({
      saved: save,
      ...(await importWeights({ content: await file!.text(), unit }, save)),
    }),
    onSuccess: async ({ saved }) => {
      if (saved) {
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: MEASUREMENTS_QUERY_KEY }),
          queryClient.invalidateQueries({ queryKey: CURRENT_USER_QUERY_KEY }),
          queryClient.invalidateQueries({ queryKey: ["vibeform", "me"] }),
        ]);
      }
    },
  });
  const report = load.data;
  const preview = report && !report.saved ? report : null;
  const code = tooLong ? TOO_LONG : apiErrorCode(load.error);

  return (
    <FormStack
      onSubmit={(event) => {
        event.preventDefault();
        load.mutate(preview !== null);
      }}
    >
      <p className="typography-supporting text-secondary">{t("weightImport.help")}</p>
      <label className="form-label">
        <span className="form-label-text">{t("weightImport.file")}</span>
        <InputControl
          type="file"
          accept=".csv,text/csv"
          required
          onChange={(event) => {
            load.reset();
            setFile(event.target.files?.[0] ?? null);
          }}
        />
      </label>
      <label className="form-label">
        <span className="form-label-text">{t("weightImport.unit")}</span>
        <SelectControl
          value={unit}
          onChange={(event) => {
            load.reset();
            setUnit(event.target.value as LoadUnit);
          }}
        >
          {UNITS.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </SelectControl>
      </label>
      {load.isError || tooLong ? (
        <FormFeedback tone="danger">
          {t(`weightImport.errors.${code && FILE_ERRORS.includes(code) ? code : "failed"}`)}
        </FormFeedback>
      ) : null}
      {report ? (
        <>
          <FormFeedback tone={report.saved ? "success" : "info"}>
            {t(report.saved ? "weightImport.done" : "weightImport.preview", {
              ready: report.ready,
              recorded: report.alreadyRecorded,
              errors: report.errors.length,
            })}
          </FormFeedback>
          {report.errors.length > 0 ? (
            <ul className="stack-list training-scroll">
              {report.errors.map(({ line, reason }) => (
                <li key={line}>
                  {t("weightImport.row", { line, reason: t(`weightImport.reasons.${reason}`) })}
                </li>
              ))}
            </ul>
          ) : null}
        </>
      ) : null}
      <FormActions>
        {report?.saved ? (
          <Button type="button" onClick={onClose}>
            {t("common.close")}
          </Button>
        ) : (
          <Button
            type="submit"
            disabled={!file || tooLong || load.isPending || preview?.ready === 0}
          >
            {preview ? t("weightImport.import", { count: preview.ready }) : t("weightImport.check")}
          </Button>
        )}
      </FormActions>
    </FormStack>
  );
};

/**
 * Brings a weight history from a CSV file, after a check of every row (US-25.2).
 * Asks for the consent to daily tracking first (ADR-068).
 */
export const WeightImportDialog: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { t } = useTranslation();
  return (
    <Modal open width="md" title={t("weightImport.title")} onClose={onClose}>
      <TrackingConsentGate onLeave={onClose}>
        <WeightImportForm onClose={onClose} />
      </TrackingConsentGate>
    </Modal>
  );
};
