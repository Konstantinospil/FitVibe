import type React from "react";
import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { Button } from "@fitvibe/ui";
import {
  getBillboard,
  getFeed,
  listSessions,
  type FeedItem,
  type SessionListItem,
} from "../services/api";
import { FeedWorkoutDialog } from "../components/composites/FeedWorkoutDialog";
import HomeFeedCard from "../components/composites/HomeFeedCard";
import { LazyWorkoutEditor } from "../components/composites/LazyWorkoutEditor";
import { RetryErrorPanel } from "../components/composites/StatusPanel";
import { TrainingPanel, TrainingSummaryCard } from "../components/composites/TrainingSurface";
import { TRAINING_DATA_CONFIG, TRAINING_TIME_UNITS } from "../config/trainingSurfaces";
import { useCurrentUserId } from "../lib/auth/useCurrentUserId";
import { START_WORKOUT_PATH } from "../lib/execution/liveWorkout";
import { FEED_QUERY_KEY } from "../lib/feed/feedQuery";
import { CALENDAR_QUERY_KEY } from "../lib/scheduling/calendarQuery";
import { logger } from "../utils/logger";

const sessionSummary = (session: SessionListItem, t: ReturnType<typeof useTranslation>["t"]) =>
  session.notes ||
  t("homeSurface.session.exercises", {
    count: session.exercise_count,
  });

const Home: React.FC = () => {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const viewerId = useCurrentUserId();
  // The workout editor behind Home's New action.
  const [creating, setCreating] = useState(false);
  // The shared workout open in the feed dialog, if any.
  const [openWorkout, setOpenWorkout] = useState<FeedItem | null>(null);

  const recentFeed = useQuery({
    queryKey: [...FEED_QUERY_KEY, "date"],
    queryFn: () =>
      getFeed({
        scope: "public",
        limit: TRAINING_DATA_CONFIG.homeRecentFeedLimit,
        sort: "date",
      }),
    staleTime: TRAINING_DATA_CONFIG.standardQueryStaleMs,
  });

  // The monthly Billboard (ADR-053): top performances and the athlete of the month.
  const billboard = useQuery({
    queryKey: [...FEED_QUERY_KEY, "billboard"],
    queryFn: () => getBillboard({ limit: TRAINING_DATA_CONFIG.homeBillboardLimit }),
    staleTime: TRAINING_DATA_CONFIG.standardQueryStaleMs,
  });

  const sessions = useQuery({
    queryKey: ["home", "recent-sessions"],
    queryFn: () =>
      listSessions({
        status: "completed",
        limit: TRAINING_DATA_CONFIG.homeRecentFeedLimit,
      }),
    staleTime: TRAINING_DATA_CONFIG.standardQueryStaleMs,
  });

  useEffect(() => {
    if (recentFeed.error) {
      logger.apiError("Failed to load Home news feed", recentFeed.error, "/api/v1/feed", "GET");
    }
  }, [recentFeed.error]);

  useEffect(() => {
    if (billboard.error) {
      logger.apiError(
        "Failed to load the Home Billboard",
        billboard.error,
        "/api/v1/feed/billboard",
        "GET",
      );
    }
  }, [billboard.error]);

  useEffect(() => {
    if (sessions.error) {
      logger.apiError("Failed to load Home activities", sessions.error, "/api/v1/sessions", "GET");
    }
  }, [sessions.error]);

  const completedSessions = useMemo(
    () =>
      [...(sessions.data?.data ?? [])]
        .filter((session) => session.status === "completed" || Boolean(session.completed_at))
        .sort(
          (a, b) =>
            new Date(b.completed_at ?? b.planned_at).getTime() -
            new Date(a.completed_at ?? a.planned_at).getTime(),
        ),
    [sessions.data],
  );

  const latest = completedSessions[0];

  const formatDate = (value: string) =>
    new Intl.DateTimeFormat(i18n.language, {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(value));

  const activityAge = (value?: string | null) => {
    if (!value) {
      return t("homeSurface.activity.noActivity");
    }

    const elapsed = Math.max(0, Date.now() - new Date(value).getTime());
    const totalMinutes = Math.floor(elapsed / TRAINING_TIME_UNITS.millisecondsPerMinute);
    const days = Math.floor(totalMinutes / TRAINING_TIME_UNITS.minutesPerDay);
    const hours = Math.floor(
      (totalMinutes % TRAINING_TIME_UNITS.minutesPerDay) / TRAINING_TIME_UNITS.minutesPerHour,
    );
    const minutes = totalMinutes % TRAINING_TIME_UNITS.minutesPerHour;

    return `${String(days).padStart(2, "0")}:${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
  };

  return (
    <section
      className="training-page home-surface"
      aria-labelledby="home-title"
      data-app-surface="home"
    >
      <h1 id="home-title">{t("homeSurface.title")}</h1>

      <div className="training-grid home-surface__grid">
        <TrainingPanel
          title={t("homeSurface.sections.recentActivity")}
          className="home-surface__metric"
        >
          <div className="training-summary-card__meta">
            {t("homeSurface.activity.timeSinceLast")}
          </div>
          <div className="home-surface__metric-value">
            {activityAge(latest?.completed_at ?? latest?.planned_at)}
          </div>
          <p>
            {latest
              ? t("homeSurface.activity.lastActivity", {
                  name: latest.title || t("homeSurface.session.workout"),
                })
              : t("homeSurface.activity.startHint")}
          </p>
          <Button variant="secondary" fullWidth onClick={() => void navigate(START_WORKOUT_PATH)}>
            {t("workoutEditor.actions.start")}
          </Button>
          <Button variant="secondary" fullWidth onClick={() => void navigate("/log")}>
            {t("homeSurface.actions.log")}
          </Button>
          <Button variant="primary" fullWidth onClick={() => setCreating(true)}>
            {t("homeSurface.actions.new")}
          </Button>
          <Button variant="secondary" fullWidth onClick={() => void navigate("/calendar")}>
            {t("homeSurface.actions.plan")}
          </Button>
          <Button variant="secondary" fullWidth onClick={() => void navigate("/journal")}>
            {t("homeSurface.actions.journal")}
          </Button>
        </TrainingPanel>

        <TrainingPanel
          title={t("homeSurface.sections.billboard")}
          className="home-surface__billboard"
        >
          {billboard.isError ? (
            <RetryErrorPanel
              message={t("homeSurface.errors.billboard")}
              retryLabel={t("actions.retry")}
              onRetry={() => {
                void billboard.refetch();
              }}
              isRetrying={billboard.isFetching}
            />
          ) : billboard.isLoading ? (
            <div className="training-empty">{t("homeSurface.loading.billboard")}</div>
          ) : (billboard.data?.performances.length ?? 0) === 0 ? (
            <div className="training-empty">{t("homeSurface.empty.billboard")}</div>
          ) : (
            <>
              {billboard.data?.athleteOfMonth ? (
                <TrainingSummaryCard
                  className="home-surface__athlete-of-month"
                  meta={t("homeSurface.billboard.athleteOfMonth")}
                  title={
                    billboard.data.athleteOfMonth.user.displayName ||
                    billboard.data.athleteOfMonth.user.username
                  }
                  supporting={t("homeSurface.billboard.monthNods", {
                    count: billboard.data.athleteOfMonth.periodNods,
                  })}
                />
              ) : null}
              <ol className="home-surface__billboard-list">
                {billboard.data?.performances.map((item) => (
                  <li key={item.feedItemId}>
                    <HomeFeedCard
                      item={item}
                      viewerId={viewerId}
                      billboard={{ rank: item.rank, periodNods: item.periodNods }}
                      onOpen={setOpenWorkout}
                    />
                  </li>
                ))}
              </ol>
            </>
          )}
        </TrainingPanel>

        <TrainingPanel title={t("homeSurface.sections.newsFeed")} className="home-surface__feed">
          <div className="training-scroll" aria-live="polite">
            {recentFeed.isError ? (
              <RetryErrorPanel
                message={t("homeSurface.errors.news")}
                retryLabel={t("actions.retry")}
                onRetry={() => {
                  void recentFeed.refetch();
                }}
                isRetrying={recentFeed.isFetching}
              />
            ) : recentFeed.isLoading ? (
              <div className="training-empty">{t("homeSurface.loading.news")}</div>
            ) : (recentFeed.data?.items.length ?? 0) === 0 ? (
              <div className="training-empty">{t("homeSurface.empty.news")}</div>
            ) : (
              <div className="home-surface__news-list">
                {recentFeed.data?.items.map((item) => (
                  <HomeFeedCard
                    key={item.feedItemId}
                    item={item}
                    viewerId={viewerId}
                    onOpen={setOpenWorkout}
                  />
                ))}
              </div>
            )}
          </div>
        </TrainingPanel>

        <TrainingPanel
          title={t("homeSurface.sections.previousActivities")}
          className="home-surface__activities"
        >
          {sessions.isError ? (
            <RetryErrorPanel
              message={t("homeSurface.errors.activities")}
              retryLabel={t("actions.retry")}
              onRetry={() => {
                void sessions.refetch();
              }}
              isRetrying={sessions.isFetching}
            />
          ) : sessions.isLoading ? (
            <div className="training-empty">{t("homeSurface.loading.activities")}</div>
          ) : completedSessions.length === 0 ? (
            <div className="training-empty">{t("homeSurface.empty.activities")}</div>
          ) : (
            <div className="home-surface__activity-list">
              {completedSessions
                .slice(0, TRAINING_DATA_CONFIG.homePreviousActivitiesLimit)
                .map((session) => (
                  <TrainingSummaryCard
                    key={session.id}
                    meta={formatDate(session.completed_at ?? session.planned_at)}
                    title={session.title || t("homeSurface.session.workoutSummary")}
                    supporting={sessionSummary(session, t)}
                    trailing={
                      <>
                        {session.points !== null && session.points !== undefined
                          ? t("homeSurface.session.points", { count: session.points })
                          : null}
                        <Button
                          size="sm"
                          variant="secondary"
                          aria-label={t("sessionDetail.details", {
                            title: session.title || t("homeSurface.session.workoutSummary"),
                          })}
                          onClick={() => void navigate(`/sessions/${session.id}`)}
                        >
                          {t("feedWorkout.open")}
                        </Button>
                      </>
                    }
                  />
                ))}
            </div>
          )}
        </TrainingPanel>
      </div>
      {openWorkout ? (
        <FeedWorkoutDialog
          item={openWorkout}
          viewerId={viewerId}
          onClose={() => setOpenWorkout(null)}
          onCopied={async (copyId) => {
            setOpenWorkout(null);
            await queryClient.invalidateQueries({ queryKey: CALENDAR_QUERY_KEY });
            void navigate(`/sessions/${copyId}`);
          }}
        />
      ) : null}

      <LazyWorkoutEditor
        open={creating}
        onClose={() => setCreating(false)}
        onSaved={(saved) => {
          void queryClient.invalidateQueries({ queryKey: CALENDAR_QUERY_KEY });
          void navigate(`/sessions/${saved.id}`);
        }}
      />
    </section>
  );
};

export default Home;
