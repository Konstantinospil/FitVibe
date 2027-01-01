import type React from "react";
import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Minus, Plus, X } from "lucide-react";
import { Button, Checkbox, IconButton } from "@fitvibe/ui";
import { useTranslation } from "react-i18next";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { ExercisePicker, useExerciseCatalog } from "../components/composites/ExercisePicker";
import { FormActions, FormFeedback } from "../components/composites/FormStack";
import { SetMetricInputFields } from "../components/composites/SetMetricInputFields";
import { RetryErrorPanel, StatusPanel } from "../components/composites/StatusPanel";
import { TrainingPanel } from "../components/composites/TrainingSurface";
import { WorkoutTimeFields } from "../components/composites/WorkoutTimeFields";
import { useCurrentUserId } from "../lib/auth/useCurrentUserId";
import {
  distanceInUnit,
  EMPTY_SET_INPUTS,
  fieldFor,
  invalidMetric,
  labelKeyFor,
  setFieldsFor,
  type SetMetricInputs,
} from "../lib/forms/setMetrics";
import {
  correctionDraft,
  correctionRequest,
  correctionTime,
  type ExerciseDraft,
  type SetDraft,
} from "../lib/sessions/correction";
import { sessionPath, sessionQueryKey } from "../lib/sessions/sessionPaths";
import { readWorkoutTime } from "../lib/sessions/workoutTime";
import type { DistanceUnit } from "../lib/units/distance";
import { distanceUnitFor, rememberDistanceUnit } from "../lib/units/exerciseDistanceUnit";
import { useSetUnits } from "../lib/units/useSetUnits";
import { generateIdempotencyKey } from "../utils/idempotency";
import { apiErrorCode } from "../services/httpApi";
import {
  correctSession,
  getSession,
  type CorrectSessionRequest,
  type SessionWithExercises,
} from "../services/sessionApi";

type CorrectionFormProps = {
  session: SessionWithExercises;
  units: Pick<ReturnType<typeof useSetUnits>, "loadUnit" | "system" | "unitsFor">;
};

const CorrectionForm: React.FC<CorrectionFormProps> = ({ session: opened, units }) => {
  const { loadUnit, system, unitsFor } = units;
  // Differences count from the workout as it was opened, also if the cache gets a newer one.
  const [session] = useState(opened);
  const { t } = useTranslation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const nextKey = useRef(0);
  const newKey = () => {
    nextKey.current += 1;
    return `new-${nextKey.current}`;
  };
  // The same correction sent again, after a lost answer, must not add its sets twice.
  const attempt = useRef<{ body: string; key: string } | null>(null);

  const [storedTime] = useState(() => correctionTime(session));
  const [when, setWhen] = useState(storedTime);
  const [exercises, setExercises] = useState<ExerciseDraft[]>(() =>
    correctionDraft(session, unitsFor, t("workoutEditor.exerciseFallback")),
  );
  const [message, setMessage] = useState<string | null>(null);
  const catalog = useExerciseCatalog({ enabled: true, source: "correction" });

  const save = useMutation({
    mutationFn: (payload: CorrectSessionRequest) => {
      const body = JSON.stringify(payload);
      if (attempt.current?.body !== body) {
        attempt.current = { body, key: generateIdempotencyKey() };
      }
      return correctSession(session.id, payload, attempt.current.key);
    },
    onSuccess: async (corrected) => {
      queryClient.setQueryData(sessionQueryKey(session.id), corrected);
      // Points, levels, records, the calendar and shared cards all follow the workout.
      await queryClient.invalidateQueries({
        predicate: ({ queryKey }) => queryKey[0] !== sessionQueryKey(session.id)[0],
        refetchType: "none",
      });
      void navigate(sessionPath(session.id));
    },
    onError: (error) =>
      setMessage(
        t(
          apiErrorCode(error) === "E.SESSION.LOG_IN_FUTURE"
            ? "logSurface.errors.future"
            : "correctWorkout.error",
        ),
      ),
  });
  const busy = save.isPending;

  const updateExercise = (key: string, update: (exercise: ExerciseDraft) => ExerciseDraft) => {
    setExercises((current) => current.map((item) => (item.key === key ? update(item) : item)));
    setMessage(null);
  };
  const updateSet = (exerciseKey: string, setKey: string, patch: Partial<SetDraft>) =>
    updateExercise(exerciseKey, (exercise) => ({
      ...exercise,
      sets: exercise.sets.map((set) => (set.key === setKey ? { ...set, ...patch } : set)),
    }));
  const changeDistanceUnit = (exercise: ExerciseDraft, unit: DistanceUnit) => {
    rememberDistanceUnit(
      { id: exercise.exerciseId, profile: exercise.distanceProfile },
      system,
      unit,
    );
    updateExercise(exercise.key, (current) => ({
      ...current,
      distanceUnit: unit,
      sets: current.sets.map((set) => ({
        ...set,
        inputs: {
          ...set.inputs,
          distance_m: distanceInUnit(
            set.inputs.distance_m,
            set.stored?.distance_m,
            current.distanceUnit,
            unit,
          ),
        },
      })),
    }));
  };
  const newSet = (inputs: SetMetricInputs = EMPTY_SET_INPUTS): SetDraft => ({
    key: newKey(),
    stored: null,
    done: true,
    removable: true,
    inputs,
  });

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) {
      return;
    }
    const payload = correctionRequest(session, exercises, loadUnit);
    if (JSON.stringify(when) !== JSON.stringify(storedTime)) {
      const time = readWorkoutTime(when, t);
      if ("error" in time) {
        setMessage(time.error);
        return;
      }
      payload.performed = { started_at: time.start, duration_min: time.minutes };
    }
    for (const exercise of exercises) {
      for (const [index, set] of exercise.sets.entries()) {
        const metric = set.done ? invalidMetric(set.inputs) : null;
        if (metric) {
          setMessage(
            t("logSurface.errors.invalidSet", {
              exercise: exercise.name,
              number: index + 1,
              field: t(labelKeyFor(fieldFor(metric), { load: loadUnit })),
            }),
          );
          return;
        }
      }
    }
    if (Object.keys(payload).length === 0) {
      void navigate(sessionPath(session.id));
      return;
    }
    setMessage(null);
    save.mutate(payload);
  };

  return (
    <form className="training-grid log-surface__grid" noValidate onSubmit={submit}>
      <TrainingPanel
        title={session.title || t("logSurface.sections.workout")}
        className="log-surface__details"
      >
        <p className="typography-supporting text-secondary">{t("correctWorkout.intro")}</p>
        <WorkoutTimeFields
          value={when}
          disabled={busy}
          onChange={(value) => {
            setWhen(value);
            setMessage(null);
          }}
        />
        {message ? <FormFeedback tone="warning">{message}</FormFeedback> : null}
        <FormActions>
          <Button type="submit" isLoading={busy}>
            {t("correctWorkout.save")}
          </Button>
          <Link to={sessionPath(session.id)}>{t("correctWorkout.cancel")}</Link>
        </FormActions>
      </TrainingPanel>

      <TrainingPanel title={t("logSurface.sections.exercises")} className="log-surface__exercises">
        <ol className="stack-list">
          {exercises.map((exercise) => (
            <li key={exercise.key} className="log-exercise">
              <div className="log-exercise__header">
                <h4>{exercise.name}</h4>
                {exercise.removable ? (
                  <IconButton
                    type="button"
                    icon={<X />}
                    label={t("logSurface.actions.removeExercise", { name: exercise.name })}
                    variant="ghost"
                    disabled={busy}
                    onClick={() => {
                      setExercises((current) =>
                        current.filter((item) => item.key !== exercise.key),
                      );
                      setMessage(null);
                    }}
                  />
                ) : null}
              </div>
              {exercise.sets.map((set, index) => (
                <fieldset key={set.key} className="log-set" disabled={busy}>
                  <legend>{t("sessionDetail.set", { number: index + 1 })}</legend>
                  <div className="set-fields">
                    {set.removable ? null : (
                      <Checkbox
                        label={t("correctWorkout.done")}
                        checked={set.done}
                        disabled={busy}
                        onChange={(event) =>
                          updateSet(exercise.key, set.key, { done: event.target.checked })
                        }
                      />
                    )}
                    <SetMetricInputFields
                      inputs={set.inputs}
                      fields={setFieldsFor(exercise.measure, exercise.timed)}
                      units={{ load: loadUnit, distance: exercise.distanceUnit }}
                      onDistanceUnitChange={(unit) => changeDistanceUnit(exercise, unit)}
                      disabled={!set.done && !set.removable}
                      onChange={(metric, value) =>
                        // Filling in a set without a target records it, also if it was skipped.
                        updateSet(exercise.key, set.key, {
                          done: true,
                          inputs: { ...set.inputs, [metric]: value },
                        })
                      }
                    />
                  </div>
                  {set.removable ? (
                    <IconButton
                      type="button"
                      icon={<Minus />}
                      label={t("logSurface.actions.removeSet", {
                        number: index + 1,
                        name: exercise.name,
                      })}
                      variant="ghost"
                      onClick={() =>
                        updateExercise(exercise.key, (current) => ({
                          ...current,
                          sets: current.sets.filter((item) => item.key !== set.key),
                        }))
                      }
                    />
                  ) : null}
                </fieldset>
              ))}
              {exercise.inBlock ? null : (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  leadingIcon={<Plus aria-hidden="true" />}
                  disabled={busy}
                  onClick={() =>
                    // A new set starts from the previous one, as in the manual Log.
                    updateExercise(exercise.key, (current) => ({
                      ...current,
                      sets: [...current.sets, newSet(current.sets.at(-1)?.inputs)],
                    }))
                  }
                >
                  {t("logSurface.actions.addSet")}
                </Button>
              )}
            </li>
          ))}
        </ol>
        <ExercisePicker
          catalog={catalog}
          disabled={busy}
          onAdd={(exercise) => {
            setExercises((current) => [
              ...current,
              {
                key: newKey(),
                rowId: null,
                exerciseId: exercise.id,
                name: exercise.name,
                distanceProfile: exercise.distance_profile,
                measure: exercise.measure,
                distanceUnit: distanceUnitFor(
                  { id: exercise.id, profile: exercise.distance_profile },
                  system,
                ),
                removable: true,
                inBlock: false,
                timed: false,
                sets: [newSet()],
              },
            ]);
            setMessage(null);
          }}
        />
      </TrainingPanel>
    </form>
  );
};

/**
 * Corrects a finished workout (`/sessions/:id/correct`, US-5.7, ADR-073): what was done
 * in each set, sets and exercises that are missing or too many, and when it took
 * place. Everything is saved in one request and the points are recalculated.
 */
const CorrectWorkout: React.FC = () => {
  const { id = "" } = useParams<{ id: string }>();
  const { t } = useTranslation();
  const userId = useCurrentUserId();
  const units = useSetUnits();
  const query = useQuery({
    queryKey: sessionQueryKey(id),
    queryFn: () => getSession(id),
    // The form starts from the stored workout, never from an older copy in the cache.
    refetchOnMount: "always",
    refetchOnWindowFocus: false,
  });
  const session = query.data;
  if (session && userId && (session.owner_id !== userId || session.status !== "completed")) {
    return <Navigate to={sessionPath(id)} replace />;
  }

  return (
    <section
      className="training-page"
      aria-labelledby="correct-workout-title"
      data-app-surface="correct-workout"
    >
      <h1 id="correct-workout-title">{t("sessionDetail.correct")}</h1>
      {query.isError ? (
        <RetryErrorPanel
          message={t("sessionDetail.loadError")}
          retryLabel={t("actions.retry")}
          onRetry={() => void query.refetch()}
          isRetrying={query.isFetching}
        />
      ) : session && units.ready && query.isFetchedAfterMount ? (
        <CorrectionForm key={session.id} session={session} units={units} />
      ) : (
        <StatusPanel kind="loading">{t("loading.app")}</StatusPanel>
      )}
    </section>
  );
};

export default CorrectWorkout;
