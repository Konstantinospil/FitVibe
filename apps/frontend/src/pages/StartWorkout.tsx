import type React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Navigate, useNavigate } from "react-router-dom";
import { Button } from "@fitvibe/ui";
import { FormFeedback } from "../components/composites/FormStack";
import { RetryErrorPanel, StatusPanel } from "../components/composites/StatusPanel";
import { TrainingPanel, TrainingSummaryCard } from "../components/composites/TrainingSurface";
import { liveSessionQueryKey, liveWorkoutPath } from "../lib/execution/liveWorkout";
import { CALENDAR_QUERY_KEY } from "../lib/scheduling/calendarQuery";
import { createSession, listSessions, updateSession } from "../services/sessionApi";

/**
 * `/start` without a workout (ADR-069, issue 290): continues the one in progress, or
 * starts an empty one to fill while training. Opening the page stores nothing.
 */
const StartWorkout: React.FC = () => {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const running = useQuery({
    queryKey: ["sessions", "in-progress"],
    queryFn: () => listSessions({ status: "in_progress" }),
    // Never from the cache: a workout finished since would be opened again.
    gcTime: 0,
  });

  const start = useMutation({
    mutationFn: async () => {
      const created = await createSession({
        planned_at: new Date().toISOString(),
        visibility: "private",
      });
      // If only this step fails, the live page offers to start the stored workout.
      return updateSession(created.id, { status: "in_progress" }).catch(() => created);
    },
    onSuccess: async (session) => {
      queryClient.setQueryData(liveSessionQueryKey(session.id), session);
      await queryClient.invalidateQueries({ queryKey: CALENDAR_QUERY_KEY });
      void navigate(liveWorkoutPath(session.id), { replace: true });
    },
  });

  const sessions = running.data?.data ?? [];
  if (sessions.length === 1) {
    return <Navigate to={liveWorkoutPath(sessions[0].id)} replace />;
  }

  return (
    <section className="training-page" aria-labelledby="start-title" data-app-surface="start">
      <h1 id="start-title">{t("liveWorkout.title")}</h1>
      {running.isPending ? (
        <StatusPanel kind="loading">{t("loading.app")}</StatusPanel>
      ) : running.isError ? (
        <RetryErrorPanel
          message={t("liveWorkout.errors.load")}
          retryLabel={t("actions.retry")}
          onRetry={() => void running.refetch()}
          isRetrying={running.isFetching}
        />
      ) : sessions.length > 0 ? (
        <TrainingPanel title={t("sessionDetail.continue")}>
          <p>{t("liveWorkout.start.several")}</p>
          {sessions.map((session) => (
            <TrainingSummaryCard
              key={session.id}
              title={session.title || t("liveWorkout.title")}
              meta={new Intl.DateTimeFormat(i18n.language, {
                dateStyle: "medium",
                timeStyle: "short",
              }).format(new Date(session.started_at ?? session.planned_at))}
              trailing={
                <Button size="sm" onClick={() => void navigate(liveWorkoutPath(session.id))}>
                  {t("sessionDetail.continue")}
                </Button>
              }
            />
          ))}
        </TrainingPanel>
      ) : (
        <TrainingPanel title={t("workoutEditor.actions.start")}>
          <p>{t("liveWorkout.start.description")}</p>
          <Button isLoading={start.isPending} onClick={() => start.mutate()}>
            {t("liveWorkout.start.action")}
          </Button>
          {start.isError ? (
            <FormFeedback tone="danger">{t("liveWorkout.errors.start")}</FormFeedback>
          ) : null}
        </TrainingPanel>
      )}
    </section>
  );
};

export default StartWorkout;
