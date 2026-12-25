import type React from "react";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { FollowButton } from "./FollowButton";
import OptionSwitch from "./OptionSwitch";
import { Pager } from "./Pager";
import { RetryErrorPanel, StatusPanel } from "./StatusPanel";
import { TrainingPanel, TrainingSummaryCard } from "./TrainingSurface";
import { TRAINING_DATA_CONFIG } from "../../config/trainingSurfaces";
import { CURRENT_USER_QUERY_KEY } from "../../lib/auth/useCurrentUserId";
import { FEED_QUERY_KEY } from "../../lib/feed/feedQuery";
import { useStepBackFromEmptyPage } from "../../lib/pagination/useStepBackFromEmptyPage";
import {
  FOLLOW_DIRECTIONS,
  getCurrentUser,
  listFollows,
  type FollowDirection,
} from "../../services/api";

const PAGE_SIZE = TRAINING_DATA_CONFIG.followPageSize;

/** The athletes the viewer follows and their own followers (US-3.5-AC02). */
export const FollowsPanel: React.FC = () => {
  const { t } = useTranslation();
  const [direction, setDirection] = useState<FollowDirection>("following");
  const [offset, setOffset] = useState(0);

  const profile = useQuery({ queryKey: CURRENT_USER_QUERY_KEY, queryFn: getCurrentUser });
  const alias = profile.data?.username;
  const follows = useQuery({
    queryKey: [...FEED_QUERY_KEY, "follows", alias, direction, offset],
    queryFn: () => listFollows(alias ?? "", direction, { limit: PAGE_SIZE, offset }),
    enabled: Boolean(alias),
  });
  const failed = profile.isError ? profile : follows;
  const users = follows.data?.users ?? [];
  const total = follows.data?.total ?? 0;

  // Unfollowing the last athlete of a later page would otherwise leave an empty page.
  const pageIsGone = follows.isSuccess && users.length === 0 && offset > 0;
  useStepBackFromEmptyPage(pageIsGone, PAGE_SIZE, setOffset);

  return (
    <TrainingPanel title={t("follow.title")}>
      <OptionSwitch
        options={FOLLOW_DIRECTIONS}
        value={direction}
        onChange={(next) => {
          setDirection(next);
          setOffset(0);
        }}
        label={t("follow.show")}
        optionLabel={(option) => t(`follow.directions.${option}`)}
      />
      {failed.isError ? (
        <RetryErrorPanel
          message={t("follow.listError")}
          retryLabel={t("actions.retry")}
          onRetry={() => void failed.refetch()}
          isRetrying={failed.isFetching}
        />
      ) : !follows.data || pageIsGone ? (
        <StatusPanel kind="loading">{t("follow.loading")}</StatusPanel>
      ) : users.length === 0 ? (
        <div className="training-empty">{t(`follow.empty.${direction}`)}</div>
      ) : (
        <>
          <p className="typography-supporting text-secondary">
            {t(`follow.count.${direction}`, { count: total })}
          </p>
          <ul className="stack-list">
            {users.map((user) => {
              const name = user.displayName || user.username;
              return (
                <li key={user.id}>
                  <TrainingSummaryCard
                    title={name}
                    meta={`@${user.username}`}
                    trailing={
                      <FollowButton
                        username={user.username}
                        name={name}
                        compact
                        following={user.viewerFollows}
                      />
                    }
                  />
                </li>
              );
            })}
          </ul>
          <Pager
            offset={offset}
            pageSize={PAGE_SIZE}
            hasNext={offset + users.length < total}
            onChange={setOffset}
          />
        </>
      )}
    </TrainingPanel>
  );
};
