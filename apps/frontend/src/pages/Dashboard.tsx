import type React from "react";
import { lazy, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button, TextLink } from "@fitvibe/ui";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { getUserBadges, getVibeStandings, type VibeStanding } from "../services/api";
import { getMyVibeformProfile } from "../lib/vibeform/api";
import { badgeText } from "../lib/badges/badgeText";
import { SOCIAL_PATH } from "../lib/social/shareLinks";
import { vibeLevelFormat } from "../lib/vibes/level";
import {
  VibeformConstellation,
  type VibeformConstellationLabels,
} from "../components/domain/VibeformConstellation";
import { LateTrainingPanel } from "../components/composites/LateTrainingPanel";
import { RetryErrorPanel } from "../components/composites/StatusPanel";
import { VIBE_KEYS, type VibeKey } from "../constants/vibes";
import { TrainingPanel, TrainingSummaryCard } from "../components/composites/TrainingSurface";

// Far down the page and not part of its main content.
const LeaderboardPanel = lazy(async () => ({
  default: (await import("../components/composites/LeaderboardPanel")).LeaderboardPanel,
}));
const FollowsPanel = lazy(async () => ({
  default: (await import("../components/composites/FollowsPanel")).FollowsPanel,
}));

const Dashboard: React.FC = () => {
  const { t, i18n } = useTranslation();
  const [selectedVibe, setSelectedVibe] = useState<VibeKey>("strength");
  const [showFitnessTestInfo, setShowFitnessTestInfo] = useState(false);

  const profileQuery = useQuery({
    queryKey: ["vibeform", "me"],
    queryFn: getMyVibeformProfile,
  });
  const badgesQuery = useQuery({
    queryKey: ["badges", "earned"],
    queryFn: getUserBadges,
  });

  const standingsQuery = useQuery({
    queryKey: ["vibe-standings", "me"],
    queryFn: getVibeStandings,
  });

  const format = vibeLevelFormat(i18n.language);
  const describe = (standing: VibeStanding) => ({
    level: t("dashboard.vibeLevel", { value: format.level(standing.level) }),
    points: t("homeSurface.session.points", { count: standing.points }),
  });

  const profile = profileQuery.data;
  const standings = standingsQuery.data;
  const selected = standings?.find((standing) => standing.vibe === selectedVibe);
  const failed = [profileQuery, standingsQuery].filter((query) => query.isError);
  const labels = Object.fromEntries(
    VIBE_KEYS.map((vibe) => [vibe, t(`vibes.${vibe}.name`)]),
  ) as VibeformConstellationLabels;

  return (
    <section
      className="training-page"
      aria-labelledby="dashboard-title"
      data-app-surface="dashboard"
    >
      <div>
        <h1 id="dashboard-title">{t("dashboard.title")}</h1>
        <p>{t("dashboard.vibeformDescription")}</p>
      </div>

      <TrainingPanel title={t("dashboard.vibeformTitle")}>
        {failed.length > 0 ? (
          <RetryErrorPanel
            message={
              profileQuery.isError ? t("dashboard.vibeformError") : t("dashboard.vibesError")
            }
            retryLabel={t("actions.retry")}
            onRetry={() => failed.forEach((query) => void query.refetch())}
            isRetrying={failed.some((query) => query.isFetching)}
          />
        ) : (
          <>
            {/* The frame keeps the constellation's size while it loads, so the
                panels below do not jump (issue 634, CLS). */}
            <div className="vibeform-frame" data-testid="vibeform-frame">
              {profile && standings ? (
                <VibeformConstellation
                  profile={profile}
                  labels={labels}
                  standings={Object.fromEntries(
                    standings.map((standing) => [standing.vibe, describe(standing)]),
                  )}
                  selectedVibe={selectedVibe}
                  onVibeSelect={setSelectedVibe}
                />
              ) : (
                <div className="training-empty">{t("dashboard.loadingVibeform")}</div>
              )}
            </div>
            {selected ? (
              <div aria-live="polite">
                <TrainingSummaryCard
                  title={labels[selected.vibe]}
                  meta={Object.values(describe(selected)).join(" · ")}
                  supporting={
                    selected.last_trained_at
                      ? t("dashboard.lastTrained", {
                          date: new Intl.DateTimeFormat(i18n.language, {
                            dateStyle: "medium",
                          }).format(new Date(selected.last_trained_at)),
                        })
                      : t("dashboard.neverTrained")
                  }
                />
              </div>
            ) : null}
            <p className="typography-supporting text-secondary">{t("dashboard.levelNote")}</p>
            <TextLink as={Link} to="/points">
              {t("dashboard.pointsHistoryLink")}
            </TextLink>
          </>
        )}
      </TrainingPanel>

      <LateTrainingPanel title={t("leaderboard.title")}>
        <LeaderboardPanel />
      </LateTrainingPanel>

      <LateTrainingPanel title={t("follow.title")}>
        <FollowsPanel />
      </LateTrainingPanel>
      <TextLink as={Link} to={SOCIAL_PATH}>
        {t("dashboard.socialLink")}
      </TextLink>

      <TrainingPanel title={t("dashboard.badgesTitle")}>
        {badgesQuery.isError ? (
          <RetryErrorPanel
            message={t("dashboard.badgesError")}
            retryLabel={t("actions.retry")}
            onRetry={() => void badgesQuery.refetch()}
            isRetrying={badgesQuery.isFetching}
          />
        ) : badgesQuery.isLoading ? (
          <div className="training-empty">{t("dashboard.loadingBadges")}</div>
        ) : badgesQuery.data?.badges.length ? (
          <div className="training-grid">
            {badgesQuery.data.badges.map((badge) => (
              <TrainingSummaryCard
                key={badge.id}
                title={badgeText(t, badge).name}
                supporting={badgeText(t, badge).description}
              />
            ))}
          </div>
        ) : (
          <div className="training-empty">{t("dashboard.noBadges")}</div>
        )}
        <TextLink as={Link} to="/badges">
          {t("badges.all")}
        </TextLink>
      </TrainingPanel>

      <TrainingPanel title={t("dashboard.fitnessTestTitle")}>
        <p>{t("dashboard.fitnessTestDescription")}</p>
        <Button
          type="button"
          variant="secondary"
          onClick={() => setShowFitnessTestInfo((current) => !current)}
          aria-expanded={showFitnessTestInfo}
        >
          {t("dashboard.fitnessTestAction")}
        </Button>
        {showFitnessTestInfo ? (
          <div className="training-empty">{t("dashboard.fitnessTestPending")}</div>
        ) : null}
      </TrainingPanel>
    </section>
  );
};

export default Dashboard;
