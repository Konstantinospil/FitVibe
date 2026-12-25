import type React from "react";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Button, SelectControl } from "@fitvibe/ui";
import { FormActions, FormFeedback, FormStack } from "../composites/FormStack";
import { RetryErrorPanel, StatusPanel } from "../composites/StatusPanel";
import { TrainingPanel } from "../composites/TrainingSurface";
import {
  EMPTY_JOURNAL,
  JOURNAL_FIELDS,
  JOURNAL_QUERY_KEY,
  JOURNAL_STEPS,
  TRACKING_CONSENT_QUERY_KEY,
} from "../../lib/tracking/tracking";
import {
  deleteJournal,
  listJournal,
  saveJournal,
  type JournalValues,
} from "../../services/trackingApi";

const isEmpty = (values: JournalValues) => JOURNAL_FIELDS.every((field) => values[field] === null);

/** The form of one day. Keyed by day in the parent, so it starts from that day's entry. */
const JournalEntryForm: React.FC<{ day: string; recorded: JournalValues | null }> = ({
  day,
  recorded,
}) => {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [values, setValues] = useState<JournalValues>(recorded ?? EMPTY_JOURNAL);
  const nothingToSave = isEmpty(values) && !recorded;

  const save = useMutation({
    mutationFn: async ({ mood, stress, sleepQuality }: JournalValues) => {
      // Emptying an entry deletes it.
      if (isEmpty({ mood, stress, sleepQuality })) {
        await deleteJournal(day);
      } else {
        await saveJournal(day, { mood, stress, sleepQuality });
      }
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: JOURNAL_QUERY_KEY }),
    // The consent may have been withdrawn on another device.
    onError: () => queryClient.invalidateQueries({ queryKey: TRACKING_CONSENT_QUERY_KEY }),
  });

  return (
    <FormStack
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate(values);
      }}
    >
      {JOURNAL_FIELDS.map((field) => (
        <label className="form-label" key={field}>
          <span className="form-label-text">{t(`journal.fields.${field}`)}</span>
          <SelectControl
            value={values[field] ?? ""}
            onChange={(event) => {
              const { value } = event.target;
              save.reset();
              setValues((current) => ({ ...current, [field]: value ? Number(value) : null }));
            }}
          >
            <option value="">{t("journal.notRecorded")}</option>
            {JOURNAL_STEPS.map((step) => (
              <option key={step} value={step}>
                {t("journal.step", { value: step, label: t(`journal.scales.${field}.${step}`) })}
              </option>
            ))}
          </SelectControl>
        </label>
      ))}
      <p className="typography-supporting text-secondary">{t("journal.private")}</p>
      {save.isError ? <FormFeedback tone="danger">{t("journal.saveError")}</FormFeedback> : null}
      {save.isSuccess ? <FormFeedback tone="success">{t("journal.saved")}</FormFeedback> : null}
      <FormActions>
        <Button type="submit" disabled={save.isPending || nothingToSave}>
          {t("journal.save")}
        </Button>
      </FormActions>
    </FormStack>
  );
};

/** Mood, stress and sleep of one day (US-25.1). */
export const JournalEntryPanel: React.FC<{ day: string }> = ({ day }) => {
  const { t } = useTranslation();
  const entry = useQuery({
    queryKey: [...JOURNAL_QUERY_KEY, day],
    queryFn: async () => (await listJournal({ from: day, to: day }))[0] ?? null,
  });

  return (
    <TrainingPanel title={t("journal.entryTitle")}>
      {entry.isError ? (
        <RetryErrorPanel
          message={t("journal.loadError")}
          retryLabel={t("actions.retry")}
          onRetry={() => void entry.refetch()}
          isRetrying={entry.isFetching}
        />
      ) : entry.data === undefined ? (
        <StatusPanel kind="loading">{t("common.loading")}</StatusPanel>
      ) : (
        <JournalEntryForm key={day} day={day} recorded={entry.data} />
      )}
    </TrainingPanel>
  );
};
