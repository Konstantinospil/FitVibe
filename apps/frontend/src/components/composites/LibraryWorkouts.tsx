import type React from "react";
import { Fragment, useEffect, useId, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { Button, InputControl } from "@fitvibe/ui";
import { CalendarPlus, Eye, Globe, Lock, Pencil, Play, Trash2 } from "lucide-react";
import OptionSwitch from "./OptionSwitch";
import { FormActions, FormFeedback, FormStack } from "./FormStack";
import { Modal } from "./Modal";
import { RetryErrorPanel } from "./StatusPanel";
import { TrainingPanel, TrainingSummaryCard } from "./TrainingSurface";
import { VibeMetricLabel } from "../domain/VibeMetricLabel";
import { TRAINING_DATA_CONFIG } from "../../config/trainingSurfaces";
import { useLoadUnit } from "../../hooks/useLoadUnit";
import { CALENDAR_QUERY_KEY } from "../../lib/scheduling/calendarQuery";
import { liveSessionQueryKey, liveWorkoutPath } from "../../lib/execution/liveWorkout";
import { blockCardProps } from "../../lib/sessions/blocks";
import { plannedStartFromInput } from "../../lib/sessions/plannedStart";
import { valuesSummary } from "../../lib/sessions/setSummary";
import { LIBRARY_WORKOUTS_QUERY_KEY, workoutVibes } from "../../lib/workouts/workoutQuery";
import { getScheduleConflictIds, updateSession } from "../../services/sessionApi";
import {
  getWorkout,
  listWorkouts,
  planWorkout,
  removeWorkout,
  updateWorkout,
  type WorkoutCard,
  type WorkoutListScope,
} from "../../services/workoutApi";
import { logger } from "../../utils/logger";

const SCOPES: readonly WorkoutListScope[] = ["mine", "public"];
const PAGE_SIZE = TRAINING_DATA_CONFIG.libraryWorkoutPageSize;

/** The message for a failed plan or start: a time clash reads differently from other errors. */
function planErrorKey(error: unknown): string {
  return getScheduleConflictIds(error) === null
    ? "librarySurface.workouts.plan.error"
    : "librarySurface.workouts.plan.conflict";
}

/** A workout's planned structure: exercises, their prescribed sets and the blocks they form. */
const WorkoutDetails: React.FC<{ workoutId: string }> = ({ workoutId }) => {
  const { t } = useTranslation();
  const { unit } = useLoadUnit();
  const detail = useQuery({
    queryKey: [...LIBRARY_WORKOUTS_QUERY_KEY, "detail", workoutId],
    queryFn: () => getWorkout(workoutId),
  });

  if (detail.isError) {
    return (
      <RetryErrorPanel
        message={t("librarySurface.workouts.details.error")}
        retryLabel={t("actions.retry")}
        onRetry={() => void detail.refetch()}
        isRetrying={detail.isFetching}
      />
    );
  }
  if (!detail.data) {
    return <div className="training-empty">{t("librarySurface.workouts.details.loading")}</div>;
  }

  const blocks = new Map(detail.data.blocks.map((block) => [block.id, block]));
  const openedBlocks = new Set<string>();
  return (
    <div data-component="library-detail">
      {detail.data.exercises.map((exercise) => {
        const block = exercise.blockId ? blocks.get(exercise.blockId) : undefined;
        const opensBlock = block !== undefined && !openedBlocks.has(block.id);
        if (block) {
          openedBlocks.add(block.id);
        }
        return (
          <Fragment key={exercise.order}>
            {opensBlock ? <TrainingSummaryCard {...blockCardProps(t, block)} /> : null}
            <TrainingSummaryCard
              title={exercise.name || t("workoutEditor.exerciseFallback")}
              meta={t("librarySurface.workouts.details.sets", { count: exercise.sets.length })}
              supporting={
                <ol className="stack-list" data-slot="workout-sets">
                  {exercise.sets.map((set) => (
                    <li key={set.order}>
                      {t("librarySurface.workouts.details.set", {
                        number: set.order,
                        values:
                          valuesSummary(t, set.planned, unit) ||
                          t("librarySurface.workouts.details.noTarget"),
                      })}
                    </li>
                  ))}
                </ol>
              }
            />
          </Fragment>
        );
      })}
    </div>
  );
};

/**
 * The Library's Workouts tab (ADR-052, US-4.6): the athlete's saved workouts and
 * everyone's public ones. Any visible workout can be looked at, planned at a
 * chosen time or started now; the owner can rename, share or remove it.
 */
export const LibraryWorkouts: React.FC = () => {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const startInputId = useId();
  const nameInputId = useId();
  const [scope, setScope] = useState<WorkoutListScope>("mine");
  const [offset, setOffset] = useState(0);
  const [detail, setDetail] = useState<WorkoutCard | null>(null);
  const [planTarget, setPlanTarget] = useState<WorkoutCard | null>(null);
  const [planStart, setPlanStart] = useState("");
  const [renameTarget, setRenameTarget] = useState<WorkoutCard | null>(null);
  const [newName, setNewName] = useState("");
  const [removeTarget, setRemoveTarget] = useState<WorkoutCard | null>(null);

  useEffect(() => {
    setOffset(0);
  }, [scope]);

  const workouts = useQuery({
    queryKey: [...LIBRARY_WORKOUTS_QUERY_KEY, "list", scope, offset],
    queryFn: () => listWorkouts({ scope, limit: PAGE_SIZE, offset }),
  });

  useEffect(() => {
    if (workouts.error) {
      logger.apiError("Failed to load Library workouts", workouts.error, "/api/v1/workouts", "GET");
    }
  }, [workouts.error]);

  const refresh = () => queryClient.invalidateQueries({ queryKey: LIBRARY_WORKOUTS_QUERY_KEY });

  const plan = useMutation({
    mutationFn: ({ id, plannedAt }: { id: string; plannedAt: string }) =>
      planWorkout(id, plannedAt),
    onSuccess: async (created) => {
      await queryClient.invalidateQueries({ queryKey: CALENDAR_QUERY_KEY });
      void navigate(`/sessions/${created.id}`);
    },
  });

  // Starting now is planning at this moment, then starting that session, as the
  // session page does for a planned workout.
  const start = useMutation({
    mutationFn: async (id: string) => {
      const created = await planWorkout(id, new Date().toISOString());
      return updateSession(created.id, { status: "in_progress" });
    },
    onSuccess: async (started) => {
      queryClient.setQueryData(liveSessionQueryKey(started.id), started);
      await queryClient.invalidateQueries({ queryKey: CALENDAR_QUERY_KEY });
      void navigate(liveWorkoutPath(started.id));
    },
  });

  const update = useMutation({
    mutationFn: ({
      id,
      ...changes
    }: {
      id: string;
      name?: string;
      visibility?: "private" | "public";
    }) => updateWorkout(id, changes),
    onSuccess: async () => {
      setRenameTarget(null);
      await refresh();
    },
  });

  const remove = useMutation({
    mutationFn: (id: string) => removeWorkout(id),
    onSuccess: async () => {
      setRemoveTarget(null);
      await refresh();
    },
  });

  const plannedAt = plannedStartFromInput(planStart);
  const trimmedName = newName.trim();
  const validName =
    trimmedName.length >= TRAINING_DATA_CONFIG.workoutNameMinLength &&
    trimmedName.length <= TRAINING_DATA_CONFIG.workoutNameMaxLength;

  const data = workouts.data?.data ?? [];
  const total = workouts.data?.total ?? 0;
  const hasNext = offset + data.length < total;

  const meta = (workout: WorkoutCard) =>
    workout.isOwner
      ? t(`librarySurface.workouts.visibility.${workout.visibility}`)
      : t("librarySurface.workouts.by", {
          name: workout.owner.displayName || workout.owner.username,
        });

  return (
    <TrainingPanel title={t("librarySurface.sections.workouts")}>
      <OptionSwitch
        options={SCOPES}
        value={scope}
        onChange={setScope}
        label={t("librarySurface.workouts.scopeLabel")}
        optionLabel={(option) => t(`librarySurface.workouts.scope.${option}`)}
      />

      {start.isError ? (
        <FormFeedback tone="danger">{t(planErrorKey(start.error))}</FormFeedback>
      ) : null}

      {workouts.isError ? (
        <RetryErrorPanel
          message={t("librarySurface.workouts.states.error")}
          retryLabel={t("actions.retry")}
          onRetry={() => void workouts.refetch()}
          isRetrying={workouts.isFetching}
        />
      ) : workouts.isLoading ? (
        <div className="training-empty">{t("librarySurface.workouts.states.loading")}</div>
      ) : data.length === 0 ? (
        <div className="training-empty">{t(`librarySurface.workouts.states.empty.${scope}`)}</div>
      ) : (
        <>
          <div data-component="library-result-grid">
            {data.map((workout) => {
              const vibes = workoutVibes(workout.typeCodes);
              return (
                <TrainingSummaryCard
                  key={workout.id}
                  title={workout.name}
                  meta={meta(workout)}
                  supporting={
                    <>
                      <div>
                        {t("librarySurface.workouts.summary", {
                          minutes: workout.plannedDurationMin,
                          count: workout.exerciseCount,
                        })}
                      </div>
                      {vibes.length > 0 ? (
                        <ul
                          className="stack-list"
                          data-slot="workout-vibes"
                          aria-label={t("librarySurface.workouts.vibesLabel")}
                        >
                          {vibes.map((vibe) => (
                            <li key={vibe}>
                              <VibeMetricLabel vibe={vibe} />
                            </li>
                          ))}
                        </ul>
                      ) : null}
                    </>
                  }
                  trailing={
                    <FormActions data-slot="library-card-actions">
                      <Button
                        size="sm"
                        variant="ghost"
                        leadingIcon={<Eye />}
                        onClick={() => setDetail(workout)}
                      >
                        {t("librarySurface.actions.details")}
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        leadingIcon={<CalendarPlus />}
                        onClick={() => {
                          plan.reset();
                          setPlanStart("");
                          setPlanTarget(workout);
                        }}
                      >
                        {t("librarySurface.workouts.actions.plan")}
                      </Button>
                      <Button
                        size="sm"
                        leadingIcon={<Play />}
                        isLoading={start.isPending && start.variables === workout.id}
                        disabled={start.isPending}
                        onClick={() => start.mutate(workout.id)}
                      >
                        {t("librarySurface.workouts.actions.start")}
                      </Button>
                      {workout.isOwner ? (
                        <>
                          <Button
                            size="sm"
                            variant="ghost"
                            leadingIcon={<Pencil />}
                            onClick={() => {
                              update.reset();
                              setNewName(workout.name);
                              setRenameTarget(workout);
                            }}
                          >
                            {t("librarySurface.workouts.actions.rename")}
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            leadingIcon={workout.visibility === "public" ? <Lock /> : <Globe />}
                            disabled={update.isPending}
                            onClick={() =>
                              update.mutate({
                                id: workout.id,
                                visibility: workout.visibility === "public" ? "private" : "public",
                              })
                            }
                          >
                            {workout.visibility === "public"
                              ? t("librarySurface.workouts.actions.makePrivate")
                              : t("librarySurface.workouts.actions.makePublic")}
                          </Button>
                          <Button
                            size="sm"
                            variant="danger"
                            leadingIcon={<Trash2 />}
                            onClick={() => {
                              remove.reset();
                              setRemoveTarget(workout);
                            }}
                          >
                            {t("librarySurface.workouts.actions.remove")}
                          </Button>
                        </>
                      ) : null}
                    </FormActions>
                  }
                />
              );
            })}
          </div>

          {update.isError && !renameTarget ? (
            <FormFeedback tone="danger">{t("librarySurface.workouts.updateError")}</FormFeedback>
          ) : null}

          <div data-component="library-pagination">
            <Button
              size="sm"
              variant="ghost"
              disabled={offset === 0}
              onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
            >
              {t("librarySurface.actions.previous")}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={!hasNext}
              onClick={() => setOffset(offset + PAGE_SIZE)}
            >
              {t("librarySurface.actions.next")}
            </Button>
          </div>
        </>
      )}

      <Modal open={Boolean(detail)} onClose={() => setDetail(null)} title={detail?.name ?? ""}>
        {detail ? <WorkoutDetails workoutId={detail.id} /> : null}
      </Modal>

      <Modal
        open={Boolean(planTarget)}
        onClose={plan.isPending ? undefined : () => setPlanTarget(null)}
        title={t("librarySurface.workouts.plan.title", { name: planTarget?.name ?? "" })}
        width="sm"
      >
        <FormStack
          onSubmit={(event) => {
            event.preventDefault();
            if (planTarget && plannedAt) {
              plan.mutate({ id: planTarget.id, plannedAt });
            }
          }}
        >
          <p className="typography-supporting text-secondary">
            {t("librarySurface.workouts.plan.description")}
          </p>
          <label className="form-label" htmlFor={startInputId}>
            <span className="form-label-text">{t("librarySurface.workouts.plan.start")}</span>
          </label>
          <InputControl
            id={startInputId}
            type="datetime-local"
            value={planStart}
            onChange={(event) => setPlanStart(event.target.value)}
          />
          <FormActions>
            <Button
              type="submit"
              disabled={plannedAt === null || plan.isPending}
              isLoading={plan.isPending}
            >
              {t("librarySurface.workouts.plan.confirm")}
            </Button>
          </FormActions>
          {plan.isError ? (
            <FormFeedback tone="danger">{t(planErrorKey(plan.error))}</FormFeedback>
          ) : null}
        </FormStack>
      </Modal>

      <Modal
        open={Boolean(renameTarget)}
        onClose={update.isPending ? undefined : () => setRenameTarget(null)}
        title={t("librarySurface.workouts.rename.title")}
        width="sm"
      >
        <FormStack
          onSubmit={(event) => {
            event.preventDefault();
            if (renameTarget && validName) {
              update.mutate({ id: renameTarget.id, name: trimmedName });
            }
          }}
        >
          <label className="form-label" htmlFor={nameInputId}>
            <span className="form-label-text">{t("librarySurface.workouts.rename.name")}</span>
          </label>
          <InputControl
            id={nameInputId}
            value={newName}
            maxLength={TRAINING_DATA_CONFIG.workoutNameMaxLength}
            onChange={(event) => setNewName(event.target.value)}
          />
          <FormActions>
            <Button
              type="submit"
              disabled={!validName || update.isPending}
              isLoading={update.isPending}
            >
              {t("librarySurface.actions.save")}
            </Button>
          </FormActions>
          {update.isError ? (
            <FormFeedback tone="danger">{t("librarySurface.workouts.updateError")}</FormFeedback>
          ) : null}
        </FormStack>
      </Modal>

      <Modal
        open={Boolean(removeTarget)}
        onClose={remove.isPending ? undefined : () => setRemoveTarget(null)}
        title={t("librarySurface.workouts.remove.title")}
        footer={
          <Button
            variant="danger"
            isLoading={remove.isPending}
            onClick={() => {
              if (removeTarget) {
                remove.mutate(removeTarget.id);
              }
            }}
          >
            {t("librarySurface.workouts.remove.confirm")}
          </Button>
        }
      >
        <p>{t("librarySurface.workouts.remove.description", { name: removeTarget?.name ?? "" })}</p>
        {remove.isError ? (
          <FormFeedback tone="danger">{t("librarySurface.workouts.remove.error")}</FormFeedback>
        ) : null}
      </Modal>
    </TrainingPanel>
  );
};
