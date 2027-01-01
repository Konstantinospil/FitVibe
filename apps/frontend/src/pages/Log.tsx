import type React from "react";
import { useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Minus, Plus, X } from "lucide-react";
import { Button, IconButton, InputControl } from "@fitvibe/ui";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import {
  createSession,
  type CreateSessionRequest,
  type SessionExerciseInput,
  type IntakeKind,
} from "../services/sessionApi";
import {
  ExercisePicker,
  useExerciseCatalog,
  type ExerciseOption,
} from "../components/composites/ExercisePicker";
import { FormFeedback } from "../components/composites/FormStack";
import { SetMetricInputFields } from "../components/composites/SetMetricInputFields";
import { WorkoutTimeFields } from "../components/composites/WorkoutTimeFields";
import { readWorkoutTime, type WorkoutTimeInputs } from "../lib/sessions/workoutTime";
import { TrainingPanel } from "../components/composites/TrainingSurface";
import { TRAINING_DATA_CONFIG, TRAINING_TIME_UNITS } from "../config/trainingSurfaces";
import {
  EMPTY_SET_INPUTS,
  fieldFor,
  invalidMetric,
  isBlankSet,
  setFieldsFor,
  labelKeyFor,
  toMetricValues,
  type SetMetricInputs,
} from "../lib/forms/setMetrics";
import { apiErrorCode } from "../services/httpApi";
import { CaloriesField } from "../components/domain/CaloriesField";
import { ResultNoteField } from "../components/domain/ResultNoteField";
import { parseCalories } from "../lib/sessions/calories";
import { INTAKE_KINDS, INTAKE_MAX_AMOUNT, parseIntakeAmount } from "../lib/sessions/intake";
import { useLoadUnit } from "../hooks/useLoadUnit";
import type { DistanceUnit } from "../lib/units/distance";
import {
  distanceUnitFor,
  rememberDistanceUnit,
  type DistanceExercise,
} from "../lib/units/exerciseDistanceUnit";
import type { LoadUnit } from "../lib/units/load";
import { CALENDAR_QUERY_KEY } from "../lib/scheduling/calendarQuery";
import {
  localDateKey,
  localTimeKey,
  SESSION_DURATION_LIMITS,
} from "../lib/scheduling/sessionSchedule";

type LoggedSet = SetMetricInputs & { key: string };

type LoggedExercise = {
  key: string;
  exerciseId: string;
  name: string;
  distanceProfile: DistanceExercise["profile"];
  measure: ExerciseOption["measure"];
  /** Unit of the distances of all its sets; null until the preference is known. */
  distanceUnit: DistanceUnit | null;
  sets: LoggedSet[];
};

const distanceExercise = ({ exerciseId, distanceProfile }: LoggedExercise): DistanceExercise => ({
  id: exerciseId,
  profile: distanceProfile,
});

/** A workout of the default length that has just ended, rounded down to the duration step. */
function defaultStart(now = new Date()): Date {
  const stepMs = SESSION_DURATION_LIMITS.step * TRAINING_TIME_UNITS.millisecondsPerMinute;
  const start =
    now.getTime() -
    TRAINING_DATA_CONFIG.sessionDurationDefaultMinutes * TRAINING_TIME_UNITS.millisecondsPerMinute;
  return new Date(Math.floor(start / stepMs) * stepMs);
}

/** Filled sets become performed work; blank rows are left out (ADR-042). */
function toExerciseInputs(
  exercises: LoggedExercise[],
  loadUnit: LoadUnit,
  distanceUnitOf: (exercise: LoggedExercise) => DistanceUnit,
): SessionExerciseInput[] {
  return exercises.map((exercise, index) => ({
    exercise_id: exercise.exerciseId,
    order: index + 1,
    sets: exercise.sets
      .filter((set) => !isBlankSet(set))
      .map((set, setIndex) => ({
        order: setIndex + 1,
        status: "completed" as const,
        ...toMetricValues(set, { load: loadUnit, distance: distanceUnitOf(exercise) }),
      })),
  }));
}

/**
 * Manual Log (`/log`, US-5.1, issue 289): record a workout that already happened. The
 * whole workout is saved in one request as a completed session, so a failed save
 * leaves nothing behind. Points come from the server and show on the session
 * page that opens after saving.
 */
const Log: React.FC = () => {
  const { t } = useTranslation();
  const { unit: loadUnit, system, ready: loadUnitReady } = useLoadUnit();
  const distanceUnitOf = (exercise: LoggedExercise) =>
    exercise.distanceUnit ?? distanceUnitFor(distanceExercise(exercise), system);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const nextKey = useRef(0);
  const newKey = () => {
    nextKey.current += 1;
    return String(nextKey.current);
  };

  const [initialStart] = useState(defaultStart);
  const [name, setName] = useState("");
  const [when, setWhen] = useState<WorkoutTimeInputs>(() => ({
    day: localDateKey(initialStart),
    time: localTimeKey(initialStart),
    length: String(TRAINING_DATA_CONFIG.sessionDurationDefaultMinutes),
  }));
  const [resultNote, setResultNote] = useState("");
  const [caloriesText, setCaloriesText] = useState("");
  // ADR-045: optional totals for the workout, saved as intake entries.
  const [intakeText, setIntakeText] = useState<Record<IntakeKind, string>>({
    water: "",
    energy: "",
  });
  const [exercises, setExercises] = useState<LoggedExercise[]>([]);
  const [message, setMessage] = useState<string | null>(null);

  const catalog = useExerciseCatalog({ enabled: true, source: "manual log" });

  const save = useMutation({
    mutationFn: (payload: CreateSessionRequest) => createSession(payload),
    onSuccess: async (session) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: CALENDAR_QUERY_KEY }),
        queryClient.invalidateQueries({ queryKey: ["home", "recent-sessions"] }),
      ]);
      void navigate(`/sessions/${session.id}`);
    },
    onError: (error) => {
      setMessage(
        apiErrorCode(error) === "E.SESSION.LOG_IN_FUTURE"
          ? t("logSurface.errors.future")
          : t("logSurface.errors.save"),
      );
    },
  });

  const addExercise = (exercise: ExerciseOption) => {
    setExercises((current) => [
      ...current,
      {
        key: newKey(),
        exerciseId: exercise.id,
        name: exercise.name,
        distanceProfile: exercise.distance_profile,
        measure: exercise.measure,
        distanceUnit: loadUnitReady
          ? distanceUnitFor({ id: exercise.id, profile: exercise.distance_profile }, system)
          : null,
        sets: [{ key: newKey(), ...EMPTY_SET_INPUTS }],
      },
    ]);
    setMessage(null);
  };

  const updateExercise = (key: string, update: (exercise: LoggedExercise) => LoggedExercise) =>
    setExercises((current) => current.map((item) => (item.key === key ? update(item) : item)));

  const changeDistanceUnit = (changed: LoggedExercise, unit: DistanceUnit) => {
    // The choice becomes the exercise's default, so distances typed elsewhere keep their
    // unit first. Typed numbers stay: the unit is chosen to match them.
    const units = exercises.map(distanceUnitOf);
    rememberDistanceUnit(distanceExercise(changed), system, unit);
    setExercises((current) =>
      current.map((item, index) => ({
        ...item,
        distanceUnit: item.key === changed.key ? unit : units[index],
      })),
    );
    setMessage(null);
  };

  const updateSet = (exerciseKey: string, setKey: string, patch: Partial<SetMetricInputs>) => {
    updateExercise(exerciseKey, (exercise) => ({
      ...exercise,
      sets: exercise.sets.map((set) => (set.key === setKey ? { ...set, ...patch } : set)),
    }));
    setMessage(null);
  };

  // A new set starts from the previous one: consecutive sets are usually similar.
  const addSet = (exerciseKey: string) =>
    updateExercise(exerciseKey, (exercise) => {
      const previous = exercise.sets[exercise.sets.length - 1];
      return {
        ...exercise,
        sets: [...exercise.sets, { ...EMPTY_SET_INPUTS, ...previous, key: newKey() }],
      };
    });

  const removeSet = (exerciseKey: string, setKey: string) =>
    updateExercise(exerciseKey, (exercise) => ({
      ...exercise,
      sets: exercise.sets.filter((set) => set.key !== setKey),
    }));

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (save.isPending) {
      return;
    }
    const time = readWorkoutTime(when, t);
    if ("error" in time) {
      setMessage(time.error);
      return;
    }
    const calories = parseCalories(caloriesText);
    if (calories === undefined) {
      setMessage(
        t("workoutResult.calories.invalid", { max: TRAINING_DATA_CONFIG.caloriesMaxKcal }),
      );
      return;
    }
    const intake: { kind: IntakeKind; amount: number }[] = [];
    for (const kind of INTAKE_KINDS) {
      if (!intakeText[kind].trim()) {
        continue;
      }
      const amount = parseIntakeAmount(kind, intakeText[kind]);
      if (amount === null) {
        setMessage(t(`workoutIntake.invalid.${kind}`, { max: INTAKE_MAX_AMOUNT[kind] }));
        return;
      }
      intake.push({ kind, amount });
    }
    if (exercises.length === 0) {
      setMessage(t("logSurface.errors.noExercises"));
      return;
    }
    for (const exercise of exercises) {
      for (const [index, set] of exercise.sets.entries()) {
        const metric = invalidMetric(set);
        if (metric) {
          setMessage(
            t("logSurface.errors.invalidSet", {
              exercise: exercise.name,
              number: index + 1,
              field: t(
                labelKeyFor(fieldFor(metric), {
                  load: loadUnit,
                }),
              ),
            }),
          );
          return;
        }
      }
    }

    setMessage(null);
    save.mutate({
      status: "completed",
      title: name.trim() || null,
      planned_at: time.start,
      planned_duration_min: time.minutes,
      // A logged workout is already done, so its note is a post-workout note (ADR-044).
      result_note: resultNote.trim() || null,
      calories,
      ...(intake.length > 0 ? { intake } : {}),
      visibility: "private",
      exercises: toExerciseInputs(exercises, loadUnit, distanceUnitOf),
    });
  };

  const busy = save.isPending;

  return (
    <section className="training-page" aria-labelledby="log-title" data-app-surface="log">
      <h1 id="log-title">{t("logSurface.title")}</h1>

      <form className="training-grid log-surface__grid" noValidate onSubmit={submit}>
        <TrainingPanel title={t("logSurface.sections.workout")} className="log-surface__details">
          <label className="form-label">
            <span className="form-label-text">{t("workoutEditor.fields.name")}</span>
            <InputControl
              value={name}
              maxLength={100}
              disabled={busy}
              onChange={(event) => setName(event.target.value)}
            />
          </label>
          <WorkoutTimeFields
            value={when}
            disabled={busy}
            onChange={(value) => {
              setWhen(value);
              setMessage(null);
            }}
          />
          <ResultNoteField value={resultNote} onChange={setResultNote} disabled={busy} />
          <CaloriesField
            value={caloriesText}
            disabled={busy}
            onChange={(value) => {
              setCaloriesText(value);
              setMessage(null);
            }}
          />
          <div className="set-fields">
            {INTAKE_KINDS.map((kind) => (
              <label key={kind} className="form-label">
                <span className="form-label-text">{t(`workoutIntake.fields.total.${kind}`)}</span>
                <InputControl
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={INTAKE_MAX_AMOUNT[kind]}
                  step={1}
                  value={intakeText[kind]}
                  disabled={busy}
                  onChange={(event) => {
                    const value = event.target.value;
                    setIntakeText((current) => ({ ...current, [kind]: value }));
                    setMessage(null);
                  }}
                />
              </label>
            ))}
          </div>
          {message ? <FormFeedback tone="warning">{message}</FormFeedback> : null}
          <Button type="submit" isLoading={busy}>
            {t("logSurface.actions.save")}
          </Button>
        </TrainingPanel>

        <TrainingPanel
          title={t("logSurface.sections.exercises")}
          className="log-surface__exercises"
        >
          <ExercisePicker catalog={catalog} disabled={busy} onAdd={addExercise} />

          {exercises.length === 0 ? (
            <div className="training-empty">{t("logSurface.empty")}</div>
          ) : (
            <ol className="stack-list">
              {exercises.map((exercise) => (
                <li key={exercise.key} className="log-exercise">
                  <div className="log-exercise__header">
                    <h4>{exercise.name}</h4>
                    <IconButton
                      type="button"
                      icon={<X />}
                      label={t("logSurface.actions.removeExercise", { name: exercise.name })}
                      variant="ghost"
                      disabled={busy}
                      onClick={() =>
                        setExercises((current) =>
                          current.filter((item) => item.key !== exercise.key),
                        )
                      }
                    />
                  </div>
                  {exercise.sets.map((set, index) => (
                    <fieldset key={set.key} className="log-set" disabled={busy}>
                      <legend>{t("sessionDetail.set", { number: index + 1 })}</legend>
                      <div className="set-fields">
                        <SetMetricInputFields
                          inputs={set}
                          fields={setFieldsFor(exercise.measure)}
                          units={{ load: loadUnit, distance: distanceUnitOf(exercise) }}
                          onDistanceUnitChange={(unit) => changeDistanceUnit(exercise, unit)}
                          loadUnitReady={loadUnitReady}
                          onChange={(metric, value) =>
                            updateSet(exercise.key, set.key, { [metric]: value })
                          }
                        />
                      </div>
                      <IconButton
                        type="button"
                        icon={<Minus />}
                        label={t("logSurface.actions.removeSet", {
                          number: index + 1,
                          name: exercise.name,
                        })}
                        variant="ghost"
                        onClick={() => removeSet(exercise.key, set.key)}
                      />
                    </fieldset>
                  ))}
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    leadingIcon={<Plus aria-hidden="true" />}
                    disabled={busy}
                    onClick={() => addSet(exercise.key)}
                  >
                    {t("logSurface.actions.addSet")}
                  </Button>
                </li>
              ))}
            </ol>
          )}
        </TrainingPanel>
      </form>
    </section>
  );
};

export default Log;
