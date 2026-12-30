import React, { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Button, InputControl } from "@fitvibe/ui";
import { useTranslation } from "react-i18next";
import {
  cloneSession,
  getSession,
  getSessionVibeChanges,
  updateSession,
  type SessionExercise,
  type SessionWithExercises,
} from "../services/sessionApi";
import { useCurrentUserId } from "../lib/auth/useCurrentUserId";
import { TrainingPanel, TrainingSummaryCard } from "../components/composites/TrainingSurface";
import { RetryErrorPanel, StatusPanel } from "../components/composites/StatusPanel";
import { FormFeedback } from "../components/composites/FormStack";
import { CALENDAR_QUERY_KEY } from "../lib/scheduling/calendarQuery";
import { durationOf, sessionEnd } from "../lib/scheduling/sessionSchedule";
import { TRAINING_DATA_CONFIG } from "../config/trainingSurfaces";
import {
  distanceMetric,
  joinMetrics,
  loadMetric,
  metric,
  setSummary,
  withAddedMark,
} from "../lib/sessions/setSummary";
import { blockCardProps, blocksByFirstExercise } from "../lib/sessions/blocks";
import { METRES_PER_UNIT } from "../lib/units/distance";
import { useSetUnits, type SetUnits } from "../lib/units/useSetUnits";
import { liveSessionQueryKey, liveWorkoutPath } from "../lib/execution/livePaths";
import { VibeChangeList } from "../components/domain/VibeChangeList";
import { ShareLinkPanel } from "../components/composites/ShareLinkPanel";
import { SessionResultPanel } from "../components/composites/SessionResultPanel";
import { SessionIntakePanel } from "../components/composites/SessionIntakePanel";
import { isVibeKey } from "../constants/vibes";
import { correctSessionPath, sessionPath, sessionQueryKey } from "../lib/sessions/sessionPaths";
import { plannedStartFromInput } from "../lib/sessions/plannedStart";
import { FEED_QUERY_KEY } from "../lib/feed/feedQuery";
import { LIBRARY_WORKOUTS_PATH, LIBRARY_WORKOUTS_QUERY_KEY } from "../lib/workouts/workoutQuery";
import { isValidWorkoutName } from "../lib/workouts/workoutName";
import { PlannedStartField } from "../components/composites/PlannedStartField";
import { saveWorkout } from "../services/workoutApi";

type Translate = ReturnType<typeof useTranslation>["t"];

const SET_META_KEYS = {
  planned: "sessionDetail.prescription",
  completed: "sessionDetail.actual",
  skipped: "sessionDetail.skipped",
} as const;

function exerciseSummary(t: Translate, exercise: SessionExercise, units: SetUnits) {
  const planned = exercise.planned;
  return joinMetrics([
    metric(t, "sets", planned?.sets),
    metric(t, "reps", planned?.reps),
    loadMetric(t, planned?.load, units.load),
    metric(t, "plannedDuration", planned?.duration),
    // An exercise-level target is in kilometres, unlike the sets' metres.
    distanceMetric(
      t,
      typeof planned?.distance === "number" ? planned.distance * METRES_PER_UNIT.km : null,
      units.distance,
    ),
    metric(t, "rpe", planned?.rpe),
    metric(t, "plannedRest", planned?.rest),
  ]);
}

const SessionExercises: React.FC<{ session: SessionWithExercises }> = ({ session }) => {
  const { t } = useTranslation();
  const { unitsFor } = useSetUnits();
  const unitsOf = ({ exercise_id, distance_profile }: SessionExercise) =>
    unitsFor({ id: exercise_id, profile: distance_profile });
  const blockStarts = blocksByFirstExercise(session);
  return (
    <TrainingPanel title={t("sessionDetail.exerciseList")}>
      {session.exercises.length === 0 ? <p>{t("sessionDetail.empty")}</p> : null}
      {session.exercises.map((exercise) => (
        <React.Fragment key={exercise.id}>
          {blockStarts.has(exercise.id) ? (
            <TrainingSummaryCard {...blockCardProps(t, blockStarts.get(exercise.id)!)} />
          ) : null}
          <TrainingSummaryCard
            title={exercise.exercise_name || t("workoutEditor.exerciseFallback")}
            meta={withAddedMark(t, t("sessionDetail.prescription"), exercise.source)}
            supporting={exerciseSummary(t, exercise, unitsOf(exercise))}
          />
          {exercise.notes ? <p>{exercise.notes}</p> : null}
          {exercise.sets.map((set) => (
            <TrainingSummaryCard
              key={set.id}
              title={t("sessionDetail.set", { number: set.order_index })}
              meta={withAddedMark(t, t(SET_META_KEYS[set.status]), set.source)}
              supporting={setSummary(t, set, unitsOf(exercise))}
            />
          ))}
        </React.Fragment>
      ))}
    </TrainingPanel>
  );
};

/**
 * Read view of one of the athlete's sessions (`/sessions/:id`): schedule, status,
 * prescription and recorded sets, and awarded points once completed. The owner can
 * start a planned session, correct a completed one (`CorrectWorkout`) and reuse any
 * session as a new private one.
 */
const SessionDetail: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const { t, i18n } = useTranslation();
  const userId = useCurrentUserId();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [copyDate, setCopyDate] = useState("");
  const [workoutName, setWorkoutName] = useState<string | null>(null);
  // The server decides who may read a session; ownership only decides which actions show.
  const queryKey = useMemo(() => sessionQueryKey(id), [id]);
  const query = useQuery({
    queryKey,
    queryFn: () => getSession(id!),
    enabled: Boolean(id),
    refetchInterval: (current) =>
      current.state.data?.status === "completed" &&
      (current.state.data.points === null || current.state.data.points === undefined)
        ? TRAINING_DATA_CONFIG.pointsPendingPollMs
        : false,
  });
  const session = query.data;
  // A link-only workout is shared, but not in the feed.
  const inFeed = session?.visibility === "public" || session?.visibility === "followers";
  const isOwner = Boolean(session && userId && session.owner_id === userId);
  // Points and Vibe changes are written in one transaction, so once points show,
  // the changes are there too (issue 289).
  const pointsAwarded =
    session?.status === "completed" && session.points !== null && session.points !== undefined;
  const vibeChanges = useQuery({
    queryKey: ["session-vibe-changes", id],
    queryFn: () => getSessionVibeChanges(id!),
    enabled: Boolean(id) && isOwner && pointsAwarded,
  });

  const dateTimeFormat = useMemo(
    () => new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium", timeStyle: "short" }),
    [i18n.language],
  );

  const start = useMutation({
    mutationFn: (sessionId: string) => updateSession(sessionId, { status: "in_progress" }),
    onSuccess: async (updated) => {
      queryClient.setQueryData(queryKey, updated);
      queryClient.setQueryData(liveSessionQueryKey(updated.id), updated);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: CALENDAR_QUERY_KEY }),
        queryClient.invalidateQueries({ queryKey: ["home", "recent-sessions"] }),
      ]);
      void navigate(liveWorkoutPath(updated.id));
    },
  });

  const reuse = useMutation({
    mutationFn: ({ sessionId, plannedAt }: { sessionId: string; plannedAt: string }) =>
      cloneSession(sessionId, {
        planned_at: plannedAt,
        plan_id: null,
        visibility: "private",
        recurrence_rule: null,
        include_actual: false,
      }),
    onSuccess: async (copy) => {
      await queryClient.invalidateQueries({ queryKey: CALENDAR_QUERY_KEY });
      void navigate(sessionPath(copy.id));
    },
  });

  // Sharing is the session's visibility: the server publishes a public workout
  // to the feed and withdraws it as soon as it is private again (US-3.2).
  const share = useMutation({
    mutationFn: ({ sessionId, shared }: { sessionId: string; shared: boolean }) =>
      updateSession(sessionId, { visibility: shared ? "public" : "private" }),
    onSuccess: async (updated) => {
      queryClient.setQueryData(queryKey, updated);
      await queryClient.invalidateQueries({ queryKey: FEED_QUERY_KEY });
    },
  });

  // ADR-052: keep this session's structure in the Library as a reusable workout.
  const saveAsWorkout = useMutation({
    mutationFn: ({ sessionId, name }: { sessionId: string; name: string }) =>
      saveWorkout({ session_id: sessionId, name }),
    onSuccess: async (workout) => {
      queryClient.setQueryData<SessionWithExercises>(queryKey, (current) =>
        current ? { ...current, saved_workout: { id: workout.id, name: workout.name } } : current,
      );
      await queryClient.invalidateQueries({ queryKey: LIBRARY_WORKOUTS_QUERY_KEY });
    },
  });

  const busy = start.isPending || reuse.isPending || share.isPending || saveAsWorkout.isPending;
  // The name starts as the session's title until the athlete edits it.
  const nameDraft = workoutName ?? session?.title ?? "";
  const trimmedWorkoutName = nameDraft.trim();
  const validWorkoutName = isValidWorkoutName(nameDraft);
  const copyPlannedAt = plannedStartFromInput(copyDate);

  const scheduledRange = (value: SessionWithExercises) =>
    dateTimeFormat.formatRange(
      new Date(value.planned_at),
      new Date(sessionEnd(value.planned_at, durationOf(value))),
    );

  return (
    <section className="training-page" aria-labelledby="session-detail-title">
      <h1 id="session-detail-title">{session?.title || t("sessionDetail.title")}</h1>
      {query.isLoading ? <StatusPanel kind="loading">{t("loading.app")}</StatusPanel> : null}
      {query.isError ? (
        <RetryErrorPanel
          message={t("sessionDetail.loadError")}
          retryLabel={t("actions.retry")}
          onRetry={() => void query.refetch()}
          isRetrying={query.isFetching}
        />
      ) : null}
      {session ? (
        <>
          <TrainingPanel title={t(`sessionDetail.${session.status}`)}>
            <p>{t("sessionDetail.plannedAt", { value: scheduledRange(session) })}</p>
            {session.started_at ? (
              <p>
                {t("sessionDetail.startedAt", {
                  value: dateTimeFormat.format(new Date(session.started_at)),
                })}
              </p>
            ) : null}
            {session.completed_at ? (
              <p>
                {t("sessionDetail.completedAt", {
                  value: dateTimeFormat.format(new Date(session.completed_at)),
                })}
              </p>
            ) : null}
            <p>
              {t("sessionDetail.visibility", {
                value: t(`visibility.labels.${session.visibility}`),
              })}
            </p>
            {session.source_session_id ? (
              <p>
                {session.source_creator
                  ? t("sessionDetail.copiedFrom", {
                      name: session.source_creator.display_name || session.source_creator.username,
                    })
                  : t("sessionDetail.copiedFromFeed")}
              </p>
            ) : null}
            {isOwner && session.status === "completed" ? (
              <>
                <Button
                  variant="secondary"
                  disabled={busy}
                  isLoading={share.isPending}
                  aria-pressed={inFeed}
                  onClick={() =>
                    share.mutate({
                      sessionId: session.id,
                      shared: !inFeed,
                    })
                  }
                >
                  {inFeed ? t("sessionDetail.stopSharing") : t("sessionDetail.shareToFeed")}
                </Button>
                <Button
                  variant="secondary"
                  disabled={busy}
                  onClick={() => void navigate(correctSessionPath(session.id))}
                >
                  {t("sessionDetail.correct")}
                </Button>
                {share.isError ? (
                  <FormFeedback tone="danger">{t("sessionDetail.saveError")}</FormFeedback>
                ) : null}
              </>
            ) : null}
            {session.notes ? <p>{session.notes}</p> : null}
            {session.completion_outcome === "stopped_early" ? (
              <p>{t("sessionDetail.stoppedEarly")}</p>
            ) : null}
            {session.status === "completed" ? (
              <p aria-live="polite">
                {session.points === null || session.points === undefined
                  ? t("sessionDetail.pointsPending")
                  : t("homeSurface.session.points", { count: session.points })}
              </p>
            ) : null}
            {isOwner && session.status === "planned" ? (
              <Button
                disabled={busy}
                isLoading={start.isPending}
                onClick={() => start.mutate(session.id)}
              >
                {t("workoutEditor.actions.start")}
              </Button>
            ) : null}
            {isOwner && session.status === "in_progress" ? (
              <Button onClick={() => void navigate(liveWorkoutPath(session.id))}>
                {t("sessionDetail.continue")}
              </Button>
            ) : null}
            {start.isError ? (
              <FormFeedback tone="danger">{t("sessionDetail.saveError")}</FormFeedback>
            ) : null}
          </TrainingPanel>
          {isOwner && session.status === "completed" ? (
            <ShareLinkPanel
              session={session}
              onVisibility={(visibility) =>
                queryClient.setQueryData(queryKey, { ...session, visibility })
              }
            />
          ) : null}
          <SessionResultPanel
            session={session}
            isOwner={isOwner}
            onChanged={(updated) => queryClient.setQueryData(queryKey, updated)}
          />
          {isOwner && session.intake ? (
            <SessionIntakePanel
              sessionId={session.id}
              intake={session.intake}
              status={session.status}
              onChanged={(intake) => queryClient.setQueryData(queryKey, { ...session, intake })}
            />
          ) : null}
          {isOwner && pointsAwarded ? (
            <TrainingPanel title={t("vibeChanges.title")} className="session-vibe-changes">
              {vibeChanges.isError ? (
                <RetryErrorPanel
                  message={t("vibeChanges.loadError")}
                  retryLabel={t("actions.retry")}
                  onRetry={() => void vibeChanges.refetch()}
                  isRetrying={vibeChanges.isFetching}
                />
              ) : vibeChanges.data ? (
                vibeChanges.data.changes.length > 0 ? (
                  <VibeChangeList
                    changes={vibeChanges.data.changes.flatMap((change) =>
                      isVibeKey(change.domain_code)
                        ? [
                            {
                              vibe: change.domain_code,
                              newLevel: change.new_level,
                              change: change.change,
                              points: change.points,
                            },
                          ]
                        : [],
                    )}
                  />
                ) : (
                  <p>{t("vibeChanges.none")}</p>
                )
              ) : (
                <StatusPanel kind="loading">{t("vibeChanges.loading")}</StatusPanel>
              )}
            </TrainingPanel>
          ) : null}
          <SessionExercises session={session} />
          {isOwner && session.status !== "canceled" ? (
            <TrainingPanel title={t("sessionDetail.reuse")}>
              <PlannedStartField
                label={t("sessionDetail.reuseDate")}
                value={copyDate}
                onChange={setCopyDate}
              />
              <Button
                variant="secondary"
                disabled={busy || copyPlannedAt === null}
                isLoading={reuse.isPending}
                onClick={() => {
                  if (copyPlannedAt) {
                    reuse.mutate({ sessionId: session.id, plannedAt: copyPlannedAt });
                  }
                }}
              >
                {t("sessionDetail.reuse")}
              </Button>
              {reuse.isError ? (
                <FormFeedback tone="danger">{t("sessionDetail.saveError")}</FormFeedback>
              ) : null}
            </TrainingPanel>
          ) : null}
          {isOwner && session.status !== "canceled" ? (
            <TrainingPanel title={t("sessionDetail.workout.title")}>
              {session.saved_workout ? (
                <>
                  <p>{t("sessionDetail.workout.saved", { name: session.saved_workout.name })}</p>
                  <Link to={LIBRARY_WORKOUTS_PATH}>{t("sessionDetail.workout.open")}</Link>
                </>
              ) : session.exercises.length === 0 ? (
                <p>{t("sessionDetail.workout.needsExercises")}</p>
              ) : (
                <>
                  <p className="typography-supporting text-secondary">
                    {t("sessionDetail.workout.description")}
                  </p>
                  <label className="form-label">
                    <span className="form-label-text">{t("sessionDetail.workout.name")}</span>
                    <InputControl
                      value={nameDraft}
                      maxLength={TRAINING_DATA_CONFIG.workoutNameMaxLength}
                      onChange={(event) => setWorkoutName(event.target.value)}
                    />
                  </label>
                  <Button
                    variant="secondary"
                    disabled={busy || !validWorkoutName}
                    isLoading={saveAsWorkout.isPending}
                    onClick={() =>
                      saveAsWorkout.mutate({ sessionId: session.id, name: trimmedWorkoutName })
                    }
                  >
                    {t("sessionDetail.workout.save")}
                  </Button>
                  {saveAsWorkout.isError ? (
                    <FormFeedback tone="danger">{t("sessionDetail.workout.error")}</FormFeedback>
                  ) : null}
                </>
              )}
            </TrainingPanel>
          ) : null}
        </>
      ) : null}
    </section>
  );
};

export default SessionDetail;
