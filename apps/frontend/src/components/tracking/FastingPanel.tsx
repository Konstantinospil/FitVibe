import type React from "react";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Button } from "@fitvibe/ui";
import { FormActions, FormFeedback } from "../composites/FormStack";
import { Pager } from "../composites/Pager";
import { RetryErrorPanel, StatusPanel } from "../composites/StatusPanel";
import { TrainingPanel, TrainingSummaryCard } from "../composites/TrainingSurface";
import { FastTimesDialog } from "./FastTimesDialog";
import { TRAINING_DATA_CONFIG, TRAINING_TIME_UNITS } from "../../config/trainingSurfaces";
import { useClock } from "../../hooks/useClock";
import { useStepBackFromEmptyPage } from "../../lib/pagination/useStepBackFromEmptyPage";
import { FASTS_QUERY_KEY, TRACKING_CONSENT_QUERY_KEY } from "../../lib/tracking/tracking";
import { fastLength, fastSpan } from "../../lib/tracking/fastText";
import {
  endFast,
  getRunningFast,
  listFasts,
  startFast,
  type Fast,
} from "../../services/trackingApi";

const PAGE_SIZE = TRAINING_DATA_CONFIG.fastPageSize;

/**
 * The fasting tracker (US-25.3): start, end, correct and look back. It has no
 * goal, streak or comparison on purpose. Only for adults (FR-017): the page that
 * shows it checks that, and so does the server.
 */
export const FastingPanel: React.FC = () => {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const [offset, setOffset] = useState(0);
  const [editing, setEditing] = useState<{ fast: Fast | null } | null>(null);

  const running = useQuery({
    queryKey: [...FASTS_QUERY_KEY, "running"],
    queryFn: getRunningFast,
  });
  const allowed = running.isSuccess;
  const history = useQuery({
    queryKey: [...FASTS_QUERY_KEY, "history", offset],
    queryFn: () => listFasts({ limit: PAGE_SIZE, offset }),
    enabled: allowed,
    placeholderData: (previous) => previous,
  });
  // Deleting the last fast of a later page would otherwise leave an empty page.
  const pageIsGone = history.isSuccess && history.data.data.length === 0 && offset > 0;
  useStepBackFromEmptyPage(pageIsGone, PAGE_SIZE, setOffset);

  const refresh = () => queryClient.invalidateQueries({ queryKey: FASTS_QUERY_KEY });
  const change = useMutation({
    mutationFn: async (fast: Fast | null) => {
      await (fast ? endFast(fast.id) : startFast());
    },
    // Also after a failure: another device may have started or ended it.
    onSettled: refresh,
    onError: () => queryClient.invalidateQueries({ queryKey: TRACKING_CONSENT_QUERY_KEY }),
  });
  const fast = running.data ?? null;
  const now = useClock(fast !== null, TRAINING_TIME_UNITS.millisecondsPerMinute);

  return (
    <TrainingPanel title={t("fasting.title")}>
      {running.isError ? (
        <RetryErrorPanel
          message={t("fasting.loadError")}
          retryLabel={t("actions.retry")}
          onRetry={() => void running.refetch()}
          isRetrying={running.isFetching}
        />
      ) : !allowed ? (
        <StatusPanel kind="loading">{t("common.loading")}</StatusPanel>
      ) : (
        <>
          {fast ? (
            <TrainingSummaryCard
              meta={t("fasting.running")}
              title={fastLength(t, fast, now)}
              supporting={fastSpan(t, fast, i18n.language)}
              trailing={
                <Button size="sm" variant="secondary" onClick={() => setEditing({ fast })}>
                  {t("fasting.correct")}
                </Button>
              }
            />
          ) : null}
          {fast && now >= Date.parse(fast.remindAt) ? (
            <FormFeedback tone="info">{t("fasting.reminder")}</FormFeedback>
          ) : null}
          {change.isError ? (
            <FormFeedback tone="danger">{t("fasting.errors.save")}</FormFeedback>
          ) : null}
          <FormActions>
            <Button disabled={change.isPending} onClick={() => change.mutate(fast)}>
              {t(fast ? "fasting.end" : "fasting.start")}
            </Button>
            {fast ? null : (
              <Button
                variant="secondary"
                disabled={change.isPending}
                onClick={() => setEditing({ fast: null })}
              >
                {t("fasting.startEarlier")}
              </Button>
            )}
          </FormActions>
          <p className="typography-supporting text-secondary">{t("fasting.healthNote")}</p>

          <h3 className="typography-card-title">{t("fasting.history")}</h3>
          {history.isError ? (
            <FormFeedback tone="danger">{t("fasting.loadError")}</FormFeedback>
          ) : history.data?.data.length ? (
            <>
              <ul className="stack-list">
                {history.data.data.map((past) => (
                  <li key={past.id}>
                    <TrainingSummaryCard
                      title={fastLength(t, past, now)}
                      supporting={fastSpan(t, past, i18n.language)}
                      trailing={
                        <Button
                          size="sm"
                          variant="secondary"
                          aria-label={t("fasting.correctNamed", {
                            span: fastSpan(t, past, i18n.language),
                          })}
                          onClick={() => setEditing({ fast: past })}
                        >
                          {t("fasting.correct")}
                        </Button>
                      }
                    />
                  </li>
                ))}
              </ul>
              {history.data.total > PAGE_SIZE ? (
                <Pager
                  offset={offset}
                  pageSize={PAGE_SIZE}
                  hasNext={offset + PAGE_SIZE < history.data.total}
                  onChange={setOffset}
                />
              ) : null}
            </>
          ) : (
            <p className="typography-supporting text-secondary">
              {history.isLoading ? t("common.loading") : t("fasting.empty")}
            </p>
          )}
        </>
      )}
      {editing ? (
        <FastTimesDialog
          fast={editing.fast}
          onClose={() => setEditing(null)}
          onChanged={() => void refresh()}
        />
      ) : null}
    </TrainingPanel>
  );
};
