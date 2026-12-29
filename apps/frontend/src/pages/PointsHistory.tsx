import type React from "react";
import type { TFunction } from "i18next";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Button, TextLink } from "@fitvibe/ui";
import { FormActions, FormFeedback } from "../components/composites/FormStack";
import { RetryErrorPanel, StatusPanel } from "../components/composites/StatusPanel";
import { TrainingPanel, TrainingSummaryCard } from "../components/composites/TrainingSurface";
import { TRAINING_DATA_CONFIG } from "../config/trainingSurfaces";
import { getPointsHistory, type PointsHistoryEntry } from "../services/api";

/** Why the points were given, in the app's language. */
function reasonOf(t: TFunction, { source_type, metadata }: PointsHistoryEntry): string {
  switch (source_type) {
    case "session_completed":
      return metadata.session_title
        ? t("pointsHistory.session", { title: metadata.session_title })
        : t("pointsHistory.untitledSession");
    case "streak_bonus":
      return t("pointsHistory.streak", { days: metadata.streak_days });
    case "seasonal_event":
      return t("pointsHistory.seasonal", { name: metadata.event_name });
    default:
      return t("pointsHistory.other");
  }
}

/** Each time the athlete earned points, with date and reason (ADR-071). */
const PointsHistory: React.FC = () => {
  const { t, i18n } = useTranslation();
  const history = useInfiniteQuery({
    queryKey: ["points", "history"],
    queryFn: ({ pageParam }) =>
      getPointsHistory({ limit: TRAINING_DATA_CONFIG.pointsHistoryPageSize, cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });
  const entries = history.data?.pages.flatMap((page) => page.items) ?? [];
  const date = new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium", timeStyle: "short" });

  return (
    <section className="training-page" aria-labelledby="points-title" data-app-surface="points">
      <div>
        <h1 id="points-title">{t("pointsHistory.title")}</h1>
        <p>{t("pointsHistory.intro")}</p>
        <TextLink as={Link} to="/dashboard">
          {t("pointsHistory.back")}
        </TextLink>
      </div>
      <TrainingPanel title={t("pointsHistory.title")}>
        {!history.data ? (
          history.isError ? (
            <RetryErrorPanel
              message={t("pointsHistory.error")}
              retryLabel={t("actions.retry")}
              onRetry={() => void history.refetch()}
              isRetrying={history.isFetching}
            />
          ) : (
            <StatusPanel kind="loading">{t("pointsHistory.loading")}</StatusPanel>
          )
        ) : entries.length === 0 ? (
          <div className="training-empty">{t("pointsHistory.empty")}</div>
        ) : (
          <ul className="stack-list">
            {entries.map((entry) => (
              <li key={entry.id}>
                <TrainingSummaryCard
                  title={reasonOf(t, entry)}
                  meta={date.format(new Date(entry.awarded_at))}
                  supporting={t("homeSurface.session.points", { count: entry.points })}
                  trailing={
                    entry.source_id ? (
                      <TextLink as={Link} to={`/sessions/${entry.source_id}`}>
                        {t("pointsHistory.open")}
                      </TextLink>
                    ) : undefined
                  }
                />
              </li>
            ))}
          </ul>
        )}
        {history.isFetchNextPageError ? (
          <FormFeedback tone="danger">{t("pointsHistory.error")}</FormFeedback>
        ) : null}
        {history.hasNextPage ? (
          <FormActions>
            <Button
              type="button"
              variant="secondary"
              isLoading={history.isFetchingNextPage}
              disabled={history.isFetchingNextPage}
              onClick={() => void history.fetchNextPage()}
            >
              {t("pointsHistory.more")}
            </Button>
          </FormActions>
        ) : null}
      </TrainingPanel>
    </section>
  );
};

export default PointsHistory;
