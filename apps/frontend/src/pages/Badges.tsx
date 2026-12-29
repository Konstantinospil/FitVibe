import type React from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { TextLink } from "@fitvibe/ui";
import { RetryErrorPanel, StatusPanel } from "../components/composites/StatusPanel";
import { TrainingPanel, TrainingSummaryCard } from "../components/composites/TrainingSurface";
import { badgeText } from "../lib/badges/badgeText";
import { getBadgeCatalog, getUserBadges } from "../services/api";

/**
 * All badges an athlete can earn, and which they have (ADR-071). Badges that
 * wait for a feature FitVibe doesn't have yet are left out.
 */
const Badges: React.FC = () => {
  const { t, i18n } = useTranslation();
  const catalog = useQuery({ queryKey: ["badges", "catalog"], queryFn: getBadgeCatalog });
  const earned = useQuery({ queryKey: ["badges", "earned"], queryFn: getUserBadges });
  const failed = [catalog, earned].filter((query) => query.isError);

  const earnedAt = new Map(earned.data?.badges.map((badge) => [badge.code, badge.earnedAt]));
  const badges = (catalog.data?.badges ?? [])
    .filter((badge) => !badge.criteria.requires || earnedAt.has(badge.code))
    .sort((a, b) => a.priority - b.priority);
  const date = new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium" });

  return (
    <section className="training-page" aria-labelledby="badges-title" data-app-surface="badges">
      <div>
        <h1 id="badges-title">{t("badges.title")}</h1>
        <p>{t("badges.intro")}</p>
        <TextLink as={Link} to="/dashboard">
          {t("badges.back")}
        </TextLink>
      </div>
      {failed.length > 0 ? (
        <RetryErrorPanel
          message={t("badges.error")}
          retryLabel={t("actions.retry")}
          onRetry={() => failed.forEach((query) => void query.refetch())}
          isRetrying={failed.some((query) => query.isFetching)}
        />
      ) : !catalog.data || !earned.data ? (
        <StatusPanel kind="loading">{t("badges.loading")}</StatusPanel>
      ) : (
        <TrainingPanel title={t("badges.count", { earned: earnedAt.size, total: badges.length })}>
          <div data-component="library-result-grid">
            {badges.map((badge) => {
              const day = earnedAt.get(badge.code);
              const { name, description } = badgeText(t, badge);
              return (
                <TrainingSummaryCard
                  key={badge.code}
                  title={name}
                  meta={
                    day
                      ? t("badges.earnedOn", { date: date.format(new Date(day)) })
                      : t("badges.notEarned")
                  }
                  supporting={description}
                />
              );
            })}
          </div>
        </TrainingPanel>
      )}
    </section>
  );
};

export default Badges;
