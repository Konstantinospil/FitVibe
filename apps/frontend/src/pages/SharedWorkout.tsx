import type React from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { TextLink } from "@fitvibe/ui";
import { FormFeedback } from "../components/composites/FormStack";
import { RetryErrorPanel, StatusPanel } from "../components/composites/StatusPanel";
import { TrainingPanel } from "../components/composites/TrainingSurface";
import { WorkoutStructure } from "../components/composites/WorkoutStructure";
import { SHARE_LINKS_QUERY_KEY } from "../lib/social/shareLinks";
import { apiErrorCode } from "../services/api";
import { openShareLink } from "../services/shareLinkApi";

/** The server's one answer for a wrong, revoked or refused link. */
const NOT_FOUND_CODE = "E.SHARE_LINK.NOT_FOUND";

/** A workout opened through a share link, whose token comes after the `#` (US-3.11). */
const SharedWorkout: React.FC = () => {
  const { t, i18n } = useTranslation();
  const token = useLocation().hash.slice(1);
  const query = useQuery({
    queryKey: [...SHARE_LINKS_QUERY_KEY, "open", token],
    queryFn: () => openShareLink(token),
    enabled: token !== "",
    retry: (count, error) => apiErrorCode(error) !== NOT_FOUND_CODE && count === 0,
  });
  const workout = query.data;
  const notFound = token === "" || apiErrorCode(query.error) === NOT_FOUND_CODE;

  const byline = () => {
    const name = workout?.owner.displayName || workout?.owner.username;
    return workout?.completedAt
      ? t("social.shared.byAt", {
          name,
          date: new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium" }).format(
            new Date(workout.completedAt),
          ),
        })
      : t("social.shared.by", { name });
  };

  return (
    <section
      className="training-page"
      aria-labelledby="shared-workout-title"
      data-app-surface="shared"
    >
      <div>
        <h1 id="shared-workout-title">{workout?.title || t("social.shared.title")}</h1>
        {workout ? <p>{byline()}</p> : null}
      </div>
      {workout?.isOwner ? <FormFeedback tone="info">{t("social.shared.own")}</FormFeedback> : null}
      {workout ? (
        <TrainingPanel title={t("social.shared.planned")}>
          <WorkoutStructure workout={workout} />
        </TrainingPanel>
      ) : notFound ? (
        <TrainingPanel title={t("social.shared.title")}>
          <p>{t("social.shared.notFound")}</p>
          <TextLink as={Link} to="/">
            {t("social.shared.home")}
          </TextLink>
        </TrainingPanel>
      ) : query.isError ? (
        <RetryErrorPanel
          message={t("social.shared.error")}
          retryLabel={t("actions.retry")}
          onRetry={() => void query.refetch()}
          isRetrying={query.isFetching}
        />
      ) : (
        <StatusPanel kind="loading">{t("social.shared.loading")}</StatusPanel>
      )}
    </section>
  );
};

export default SharedWorkout;
