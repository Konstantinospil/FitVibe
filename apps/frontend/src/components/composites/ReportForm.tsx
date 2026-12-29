import type React from "react";
import { useId, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Button, TextareaControl } from "@fitvibe/ui";
import { FormActions, FormFeedback, FormStack } from "./FormStack";
import { TRAINING_DATA_CONFIG } from "../../config/trainingSurfaces";

export interface ReportFormProps {
  /** What is reported; names the form for assistive technology. */
  title: string;
  onReport: (reason: string) => Promise<void>;
}

/** Tells the moderators what is wrong with a shared workout or a comment (US-3.7). */
export const ReportForm: React.FC<ReportFormProps> = ({ title, onReport }) => {
  const { t } = useTranslation();
  const reasonId = useId();
  const [reason, setReason] = useState("");
  const trimmed = reason.trim();
  const report = useMutation({ mutationFn: onReport });

  return (
    <section aria-label={title}>
      {report.isSuccess ? (
        <FormFeedback tone="success">{t("feedWorkout.report.sent")}</FormFeedback>
      ) : (
        <FormStack
          onSubmit={(event) => {
            event.preventDefault();
            if (trimmed !== "") {
              report.mutate(trimmed);
            }
          }}
        >
          <p className="typography-supporting text-secondary">
            {t("feedWorkout.report.description")}
          </p>
          <label className="form-label" htmlFor={reasonId}>
            <span className="form-label-text">{t("feedWorkout.report.reason")}</span>
          </label>
          <TextareaControl
            id={reasonId}
            value={reason}
            maxLength={TRAINING_DATA_CONFIG.feedReportReasonMaxLength}
            onChange={(event) => setReason(event.target.value)}
          />
          <FormActions>
            <Button
              type="submit"
              variant="danger"
              disabled={trimmed === "" || report.isPending}
              isLoading={report.isPending}
            >
              {t("feedWorkout.report.confirm")}
            </Button>
          </FormActions>
          {report.isError ? (
            <FormFeedback tone="danger">{t("feedWorkout.report.error")}</FormFeedback>
          ) : null}
        </FormStack>
      )}
    </section>
  );
};
