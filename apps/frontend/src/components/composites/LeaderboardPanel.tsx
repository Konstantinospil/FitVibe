import type React from "react";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import OptionSwitch from "./OptionSwitch";
import { RetryErrorPanel, StatusPanel } from "./StatusPanel";
import { TrainingPanel, TrainingSummaryCard } from "./TrainingSurface";
import { TRAINING_DATA_CONFIG } from "../../config/trainingSurfaces";
import {
  getLeaderboard,
  LEADERBOARD_PERIODS,
  LEADERBOARD_SCOPES,
  type LeaderboardEntry,
  type LeaderboardPeriod,
  type LeaderboardScope,
} from "../../services/api";

/**
 * Points of the current week or month (ADR-048): athletes who opted in, and the
 * viewer's own place, which only they see.
 */
export const LeaderboardPanel: React.FC = () => {
  const { t } = useTranslation();
  const [scope, setScope] = useState<LeaderboardScope>("global");
  const [period, setPeriod] = useState<LeaderboardPeriod>("week");

  const board = useQuery({
    queryKey: ["leaderboard", scope, period],
    queryFn: () => getLeaderboard({ scope, period, limit: TRAINING_DATA_CONFIG.leaderboardLimit }),
    staleTime: TRAINING_DATA_CONFIG.standardQueryStaleMs,
  });

  const viewer = board.data?.viewer ?? null;
  const isViewer = (entry: LeaderboardEntry) => entry.user.id === viewer?.user.id;
  const viewerIsListed = board.data?.leaderboard.some(isViewer) ?? false;

  const card = (entry: LeaderboardEntry) => {
    const name = entry.user.displayName || entry.user.username;
    return (
      <TrainingSummaryCard
        meta={t("leaderboard.rank", { rank: entry.rank })}
        title={isViewer(entry) ? t("leaderboard.you", { name }) : name}
        supporting={t("homeSurface.session.points", { count: entry.points })}
      />
    );
  };

  return (
    <TrainingPanel title={t("leaderboard.title")}>
      <OptionSwitch
        options={LEADERBOARD_SCOPES}
        value={scope}
        onChange={setScope}
        label={t("leaderboard.scope")}
        optionLabel={(option) => t(`leaderboard.scopes.${option}`)}
      />
      <OptionSwitch
        options={LEADERBOARD_PERIODS}
        value={period}
        onChange={setPeriod}
        label={t("leaderboard.period")}
        optionLabel={(option) => t(`leaderboard.periods.${option}`)}
      />
      {board.isError ? (
        <RetryErrorPanel
          message={t("leaderboard.error")}
          retryLabel={t("actions.retry")}
          onRetry={() => void board.refetch()}
          isRetrying={board.isFetching}
        />
      ) : !board.data ? (
        <StatusPanel kind="loading">{t("leaderboard.loading")}</StatusPanel>
      ) : board.data.leaderboard.length === 0 ? (
        <div className="training-empty">{t("leaderboard.empty")}</div>
      ) : (
        <>
          <ol className="stack-list">
            {board.data.leaderboard.map((entry) => (
              <li key={entry.user.id}>{card(entry)}</li>
            ))}
          </ol>
          {viewer && !viewerIsListed ? card(viewer) : null}
        </>
      )}
      <p className="typography-supporting text-secondary">{t("leaderboard.privacy")}</p>
    </TrainingPanel>
  );
};
