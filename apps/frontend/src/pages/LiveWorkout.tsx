import type React from "react";
import { useEffect, useRef, useState } from "react";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { SetMetricInputFields } from "../components/composites/SetMetricInputFields";
import { Pause, Play, Plus, RotateCcw } from "lucide-react";
import { Button, MetricCard } from "@fitvibe/ui";
import type { TFunction } from "i18next";
import { TrainingPanel, TrainingSummaryCard } from "../components/composites/TrainingSurface";
import { RetryErrorPanel, StatusPanel } from "../components/composites/StatusPanel";
import { FormActions, FormFeedback, FormStack } from "../components/composites/FormStack";
import { Modal } from "../components/composites/Modal";
import { ExercisePicker, useExerciseCatalog } from "../components/composites/ExercisePicker";
import { useClock } from "../hooks/useClock";
import {
  activeSeconds,
  currentPosition,
  elapsedSeconds,
  exerciseSeconds,
  fieldsFor,
  formatClock,
  nextPosition,
  positionOf,
  restRemaining,
  setSeconds,
  summarize,
  workEndsAt,
  type LivePosition,
} from "../lib/execution/liveWorkout";
import {
  useLiveWorkout,
  type FinishChoice,
  type LiveCommand,
} from "../lib/execution/useLiveWorkout";
import {
  distanceInUnit,
  fieldFor,
  invalidMetric,
  labelKeyFor,
  pickTargetValues,
  toEditedValues,
  toMetricInputs,
  type SetMetricInputs,
  type SetMetricValues,
} from "../lib/forms/setMetrics";
import { useScreenWakeLock } from "../lib/execution/useScreenWakeLock";
import { rememberDistanceUnit } from "../lib/units/exerciseDistanceUnit";
import { useSetUnits, type SetUnits } from "../lib/units/useSetUnits";
import type { DistanceUnit } from "../lib/units/distance";
import { setSummary, valuesSummary, withAddedMark } from "../lib/sessions/setSummary";
import { blockCardProps, blocksByFirstExercise } from "../lib/sessions/blocks";
import { apiErrorCode } from "../services/httpApi";
import { CaloriesField } from "../components/domain/CaloriesField";
import { ResultNoteField } from "../components/domain/ResultNoteField";
import { TRAINING_DATA_CONFIG } from "../config/trainingSurfaces";
import { parseCalories } from "../lib/sessions/calories";
import { SessionIntakePanel } from "../components/composites/SessionIntakePanel";
import { WorkoutPhotoField } from "../components/composites/WorkoutPhotoField";
import { readImagePreview } from "../lib/media/imageFile";
import { PHOTO_MESSAGE_VALUES, PHOTO_PROBLEM_KEYS } from "../lib/sessions/workoutPhoto";
import type {
  AddedExercisePosition,
  SessionBlock,
  SessionCompletionOutcome,
  SessionExercise,
  SessionSetPlannedValues,
  SessionWithExercises,
} from "../services/sessionApi";

const SET_META_KEYS = {
  planned: "sessionDetail.prescription",
  completed: "sessionDetail.actual",
  skipped: "sessionDetail.skipped",
} as const;

const exerciseName = (t: TFunction, exercise: SessionExercise) =>
  exercise.exercise_name || t("workoutEditor.exerciseFallback");

const distanceExercise = ({ exercise_id, distance_profile }: SessionExercise) => ({
  id: exercise_id,
  profile: distance_profile,
});

/** A new set starts from the last one's target, or from what was done in it. */
function plannedFromLast(exercise: SessionExercise): SessionSetPlannedValues | null {
  const last = exercise.sets[exercise.sets.length - 1];
  if (!last) {
    return null;
  }
  if (last.planned) {
    return last.planned;
  }
  if (last.status !== "completed") {
    return null;
  }
  return { ...pickTargetValues(last), rest_sec: last.rest_sec ?? null };
}

const errorMessageKey = (error: unknown) =>
  apiErrorCode(error) === "E.SESSION.NOT_ACTIVE"
    ? "liveWorkout.errors.notActive"
    : "liveWorkout.errors.save";

type LiveTimeProps = {
  session: SessionWithExercises;
  /** Reads the seconds to show from the workout's stored timestamps. */
  seconds: (session: SessionWithExercises, now: number) => number;
  className?: string;
};

/** A running time. It ticks by itself, so the rest of the page doesn't render every second. */
const LiveTime: React.FC<LiveTimeProps> = ({ session, seconds, className }) => {
  const now = useClock(true);
  return (
    <span className={className} role="timer">
      {formatClock(seconds(session, now))}
    </span>
  );
};

type SetTimerProps = {
  session: SessionWithExercises;
  /** Seconds of work in each round of the current set's block, if it names any. */
  workSec: number | null;
  /** When this page was opened. */
  openedAt: number;
  /** The round's work time ran out since this page was opened. */
  onWorkDone: () => void;
  /** A recorded set is being corrected: only a running rest still matters. */
  correcting: boolean;
  disabled: boolean;
  onRestart: () => void;
};

/**
 * The rest left, then the time on the current set and on its exercise. A timed round
 * counts its work down instead, and ends by itself (ADR-069).
 */
const SetTimer: React.FC<SetTimerProps> = ({
  session,
  workSec,
  openedAt,
  onWorkDone,
  correcting,
  disabled,
  onRestart,
}) => {
  const { t } = useTranslation();
  const now = useClock(true);
  const due = currentPosition(session) !== null;
  const rest = session.paused_at ? 0 : restRemaining(session, now);
  const work =
    workSec === null || rest > 0 ? null : Math.max(0, workSec - setSeconds(session, now));
  // Browsers stop a hidden page's clock, so a round that ran out in the background ends
  // when the page returns, one after the other. One that ran out before the page was
  // opened waits for the athlete, who may not have done it.
  const ranOut = work === 0 && (workEndsAt(session, workSec) ?? 0) > openedAt;
  const ended = useRef(false);
  useEffect(() => {
    if (!ranOut) {
      ended.current = false;
    } else if (!correcting && !disabled && !ended.current) {
      // Once per round: if saving fails, the athlete decides.
      ended.current = true;
      onWorkDone();
    }
  });
  if (rest === 0 && (!due || correcting)) {
    return null;
  }
  const resting = rest > 0;
  return (
    <div className="live-rest">
      <span>
        {t(
          resting ? "liveWorkout.rest" : work === null ? "liveWorkout.setTime" : "liveWorkout.work",
        )}
      </span>
      <span className="live-rest__value" role="timer">
        {formatClock(resting ? rest : (work ?? setSeconds(session, now)))}
      </span>
      {due ? (
        <span className="typography-supporting text-secondary">
          {t("liveWorkout.exerciseTime", { value: formatClock(exerciseSeconds(session, now)) })}
        </span>
      ) : null}
      {due ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          leadingIcon={<RotateCcw aria-hidden="true" />}
          disabled={disabled}
          onClick={onRestart}
        >
          {t(resting ? "liveWorkout.actions.endRest" : "liveWorkout.actions.restartSetTimer")}
        </Button>
      ) : null}
    </div>
  );
};

type CurrentSetProps = {
  /** Lets a timed round submit its values when its work time ends. */
  formRef: React.Ref<HTMLFormElement>;
  position: LivePosition;
  units: SetUnits;
  /** The athlete chose another distance unit for this exercise. */
  onDistanceUnit: (unit: DistanceUnit) => void;
  disabled: boolean;
  /** Set when a recorded set is being corrected; leaves it as it was. */
  onCancel?: () => void;
  /** Values to complete the set with (load in kilograms), or null to skip it. */
  onRecord: (values: SetMetricValues | null) => void;
};

/** The set to do now, or a recorded one to correct: its target, the values, and the actions. */
const CurrentSet: React.FC<CurrentSetProps> = ({
  formRef,
  position,
  units,
  onDistanceUnit,
  disabled,
  onCancel,
  onRecord,
}) => {
  const { t } = useTranslation();
  const { set, exercise, setNumber, setCount } = position;
  // Keyed by set id and unit in the parent, so the fields start from what was
  // recorded, or from this set's target.
  const start = set.status === "completed" ? set : set.planned;
  const [inputs, setInputs] = useState<SetMetricInputs>(() => toMetricInputs(start, units));
  const [message, setMessage] = useState<string | null>(null);
  const fields = fieldsFor(position);
  const heading = useRef<HTMLHeadingElement>(null);
  const correcting = Boolean(onCancel);
  // A correction starts from the plan further down, so bring the form into view.
  useEffect(() => {
    if (correcting) {
      heading.current?.focus();
    }
  }, [correcting]);
  const target = valuesSummary(t, set.planned, units);

  const complete = (event: React.FormEvent) => {
    event.preventDefault();
    const metric = invalidMetric(inputs, fields);
    if (metric) {
      setMessage(
        t("liveWorkout.errors.invalidSet", { field: t(labelKeyFor(fieldFor(metric), units)) }),
      );
      return;
    }
    setMessage(null);
    onRecord(toEditedValues(inputs, start, units));
  };

  return (
    <FormStack
      ref={formRef}
      className="live-set"
      noValidate
      onSubmit={complete}
      aria-labelledby="live-set-title"
    >
      <div className="live-set__heading">
        <h2 ref={heading} tabIndex={-1} id="live-set-title" className="typography-section-title">
          {exerciseName(t, exercise)}
        </h2>
        <p className="text-secondary">
          {t(
            correcting
              ? "liveWorkout.current.correcting"
              : position.block
                ? "liveWorkout.current.roundOf"
                : "liveWorkout.current.setOf",
            { number: setNumber, count: setCount },
          )}
        </p>
      </div>
      <p className="live-set__target text-secondary">
        {target
          ? t("liveWorkout.current.target", { value: target })
          : t("liveWorkout.current.noTarget")}
      </p>
      <fieldset className="set-fields" disabled={disabled}>
        <legend className="sr-only">{t("liveWorkout.current.values")}</legend>
        <SetMetricInputFields
          inputs={inputs}
          fields={fields}
          units={units}
          onDistanceUnitChange={(unit) => {
            setInputs((current) => ({
              ...current,
              distance_m: distanceInUnit(
                current.distance_m,
                start?.distance_m,
                units.distance,
                unit,
              ),
            }));
            onDistanceUnit(unit);
          }}
          onChange={(metric, value) => {
            setInputs((current) => ({ ...current, [metric]: value }));
            setMessage(null);
          }}
        />
      </fieldset>
      {message ? <FormFeedback tone="warning">{message}</FormFeedback> : null}
      <FormActions>
        <Button type="submit" disabled={disabled}>
          {t(correcting ? "liveWorkout.actions.saveCorrection" : "liveWorkout.actions.completeSet")}
        </Button>
        <Button
          type="button"
          variant="secondary"
          disabled={disabled}
          onClick={() => onRecord(null)}
        >
          {t("liveWorkout.actions.skipSet")}
        </Button>
        {onCancel ? (
          <Button type="button" variant="ghost" disabled={disabled} onClick={onCancel}>
            {t("liveWorkout.actions.cancelCorrection")}
          </Button>
        ) : null}
      </FormActions>
    </FormStack>
  );
};

type FinishDialogProps = {
  open: boolean;
  session: SessionWithExercises;
  busy: boolean;
  error: string | null;
  onChoose: (choice: FinishChoice) => void;
  onClose: () => void;
};

/** Save as completed, save as stopped early, or discard after a second confirmation. */
const FinishDialog: React.FC<FinishDialogProps> = ({
  open,
  session,
  busy,
  error,
  onChoose,
  onClose,
}) => {
  const { t } = useTranslation();
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [resultNote, setResultNote] = useState("");
  const [caloriesText, setCaloriesText] = useState("");
  const [caloriesInvalid, setCaloriesInvalid] = useState(false);
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [photoProblem, setPhotoProblem] = useState<string | null>(null);
  const summary = summarize(session);
  const save = (outcome: SessionCompletionOutcome) => {
    const calories = parseCalories(caloriesText);
    setCaloriesInvalid(calories === undefined);
    if (calories !== undefined) {
      onChoose({ kind: "save", outcome, resultNote, calories, photo });
    }
  };
  const choosePhoto = (file: File) => {
    setPhotoProblem(null);
    setPhoto(file);
    readImagePreview(file).then(setPhotoPreview, () => setPhotoPreview(null));
  };
  const removePhoto = () => {
    setPhoto(null);
    setPhotoPreview(null);
    setPhotoProblem(null);
  };
  const close = () => {
    setConfirmDiscard(false);
    onClose();
  };

  return (
    <Modal
      open={open}
      title={confirmDiscard ? t("liveWorkout.finish.discardTitle") : t("liveWorkout.finish.title")}
      onClose={busy ? undefined : close}
      closeOnBackdrop={!busy}
      width="sm"
      footer={
        confirmDiscard ? (
          <>
            <Button variant="secondary" disabled={busy} onClick={() => setConfirmDiscard(false)}>
              {t("liveWorkout.actions.keepWorkout")}
            </Button>
            <Button variant="danger" isLoading={busy} onClick={() => onChoose({ kind: "discard" })}>
              {t("liveWorkout.actions.confirmDiscard")}
            </Button>
          </>
        ) : (
          <FormActions>
            <Button isLoading={busy} onClick={() => save("completed")}>
              {t("liveWorkout.actions.saveCompleted")}
            </Button>
            <Button variant="secondary" disabled={busy} onClick={() => save("stopped_early")}>
              {t("liveWorkout.actions.saveStoppedEarly")}
            </Button>
            <Button variant="ghost" disabled={busy} onClick={() => setConfirmDiscard(true)}>
              {t("liveWorkout.actions.discard")}
            </Button>
          </FormActions>
        )
      }
    >
      <FormStack as="div" className="live-finish">
        {error ? <FormFeedback tone="danger">{error}</FormFeedback> : null}
        {confirmDiscard ? (
          <>
            <p>{t("liveWorkout.finish.discardWarning")}</p>
            {session.saved_workout ? (
              <p>
                {t("liveWorkout.finish.discardSavedWorkout", {
                  name: session.saved_workout.name,
                })}
              </p>
            ) : null}
          </>
        ) : (
          <>
            <div className="metric-card-grid">
              <MetricCard
                label={t("liveWorkout.clock.active")}
                value={<LiveTime session={session} seconds={activeSeconds} />}
              />
              <MetricCard
                label={t("liveWorkout.finish.exercises")}
                value={t("liveWorkout.ofTotal", {
                  value: summary.completedExercises,
                  total: summary.totalExercises,
                })}
              />
              <MetricCard label={t("liveWorkout.finish.done")} value={summary.completedSets} />
              <MetricCard label={t("liveWorkout.finish.skipped")} value={summary.skippedSets} />
              <MetricCard label={t("liveWorkout.finish.remaining")} value={summary.remainingSets} />
            </div>
            {summary.addedSets > 0 || summary.addedExercises > 0 ? (
              <p>
                {t("liveWorkout.finish.added", {
                  exercises: summary.addedExercises,
                  sets: summary.addedSets,
                })}
              </p>
            ) : null}
            <p>{t("liveWorkout.finish.scoring")}</p>
            <ResultNoteField value={resultNote} onChange={setResultNote} disabled={busy} />
            <CaloriesField
              value={caloriesText}
              disabled={busy}
              onChange={(value) => {
                setCaloriesText(value);
                setCaloriesInvalid(false);
              }}
            />
            {caloriesInvalid ? (
              <FormFeedback tone="warning">
                {t("workoutResult.calories.invalid", {
                  max: TRAINING_DATA_CONFIG.caloriesMaxKcal,
                })}
              </FormFeedback>
            ) : null}
            <WorkoutPhotoField
              src={photoPreview}
              compact
              onSelect={choosePhoto}
              onReject={(problem) =>
                setPhotoProblem(t(PHOTO_PROBLEM_KEYS[problem], PHOTO_MESSAGE_VALUES))
              }
              onRemove={removePhoto}
              busy={busy}
              feedback={photoProblem ? { tone: "warning", text: photoProblem } : null}
            />
          </>
        )}
      </FormStack>
    </Modal>
  );
};

/**
 * Live workout (`/start/:id`, issue 365, ADR-043): record each set as it happens.
 * The server stores every change at once, so a reload or another device picks up
 * where the athlete left off. Timers come from the stored timestamps.
 */
const LiveWorkout: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { query, command, finish, update } = useLiveWorkout(id);
  const [finishing, setFinishing] = useState(false);
  const [correctingId, setCorrectingId] = useState<string | null>(null);
  const setForm = useRef<HTMLFormElement>(null);
  const [openedAt] = useState(() => Date.now());
  // Set while a timed round that ran out submits its form.
  const atWorkEnd = useRef(false);
  const session = query.data;
  const active = session?.status === "in_progress";
  const paused = Boolean(session?.paused_at);
  const catalog = useExerciseCatalog({ enabled: active, source: "live workout" });
  const { unitsFor, loadUnit, system, ready: loadUnitReady } = useSetUnits();
  // Timed rounds are followed hands-free, so the screen stays on for them.
  useScreenWakeLock(
    active &&
      !paused &&
      session !== undefined &&
      Boolean(currentPosition(session)?.block?.work_sec),
  );
  const blockStarts = session ? blocksByFirstExercise(session) : new Map<string, SessionBlock>();

  const unitsOf = (exercise: SessionExercise) => unitsFor(distanceExercise(exercise));

  const run = (input: LiveCommand, onSaved?: () => void) => {
    if (!command.isPending) {
      command.mutate(input, { onSuccess: onSaved });
    }
  };

  const addExercise = (exerciseId: string, position: AddedExercisePosition) => {
    run({ kind: "addExercise", exerciseId, position });
    catalog.reset();
  };

  const chooseFinish = (choice: FinishChoice) =>
    finish.mutate(choice, {
      onSuccess: () => {
        setFinishing(false);
        void navigate(choice.kind === "discard" ? "/" : `/sessions/${id}`);
      },
    });

  if (query.isLoading) {
    return (
      <section
        className="training-page"
        aria-labelledby="live-title"
        data-app-surface="live-workout"
      >
        <h1 id="live-title">{t("liveWorkout.title")}</h1>
        <StatusPanel kind="loading">{t("loading.app")}</StatusPanel>
      </section>
    );
  }

  if (!session) {
    return (
      <section
        className="training-page"
        aria-labelledby="live-title"
        data-app-surface="live-workout"
      >
        <h1 id="live-title">{t("liveWorkout.title")}</h1>
        <RetryErrorPanel
          message={t("sessionDetail.loadError")}
          retryLabel={t("actions.retry")}
          onRetry={() => void query.refetch()}
          isRetrying={query.isFetching}
        />
      </section>
    );
  }

  // A finished or canceled workout is read on its own page.
  if (session.status === "completed" || session.status === "canceled") {
    return <Navigate to={`/sessions/${session.id}`} replace />;
  }

  const title = session.title || t("liveWorkout.title");
  const current = active ? currentPosition(session) : null;
  const correcting = active && correctingId ? positionOf(session, correctingId) : null;
  const position = correcting ?? current;
  // While a set is corrected, the one that was due comes next.
  const next = correcting ? current : active ? nextPosition(session) : null;
  const progress = summarize(session);
  const busy = command.isPending || finish.isPending;

  return (
    <section className="training-page" aria-labelledby="live-title" data-app-surface="live-workout">
      <h1 id="live-title">{title}</h1>

      {session.status === "planned" ? (
        <TrainingPanel title={t("sessionDetail.planned")}>
          <p>{t("liveWorkout.notStarted")}</p>
          <Button isLoading={command.isPending} onClick={() => run({ kind: "start" })}>
            {t("workoutEditor.actions.start")}
          </Button>
          {command.isError ? (
            <FormFeedback tone="danger">{t(errorMessageKey(command.error))}</FormFeedback>
          ) : null}
        </TrainingPanel>
      ) : (
        <>
          <section
            className="live-clock"
            data-state={paused ? "paused" : "running"}
            aria-label={t("liveWorkout.clock.label")}
          >
            <div className="live-clock__primary">
              <span className="typography-supporting text-secondary">
                {paused ? t("liveWorkout.clock.paused") : t("liveWorkout.clock.active")}
              </span>
              <LiveTime session={session} seconds={activeSeconds} className="live-clock__value" />
            </div>
            <div className="live-clock__secondary">
              <span className="typography-supporting text-secondary">
                {t("liveWorkout.clock.elapsed")}
              </span>
              <LiveTime
                session={session}
                seconds={elapsedSeconds}
                className="live-clock__value live-clock__value--small"
              />
            </div>
            <div className="live-clock__secondary">
              <span className="typography-supporting text-secondary">
                {t("liveWorkout.finish.done")}
              </span>
              <span className="live-clock__value live-clock__value--small">
                {t("liveWorkout.ofTotal", {
                  value: progress.completedSets,
                  total: progress.totalSets,
                })}
              </span>
            </div>
            <FormActions className="live-clock__actions">
              <Button
                variant="secondary"
                leadingIcon={paused ? <Play aria-hidden="true" /> : <Pause aria-hidden="true" />}
                disabled={busy}
                onClick={() => run({ kind: paused ? "resume" : "pause" })}
              >
                {paused ? t("liveWorkout.actions.resume") : t("liveWorkout.actions.pause")}
              </Button>
              <Button disabled={busy} onClick={() => setFinishing(true)}>
                {t("liveWorkout.actions.finish")}
              </Button>
            </FormActions>
          </section>

          {command.isError ? (
            <FormFeedback tone="danger">{t(errorMessageKey(command.error))}</FormFeedback>
          ) : null}

          <div className="training-grid live-surface__grid">
            <div className="flex flex--column flex--gap-md">
              <TrainingPanel
                title={t("liveWorkout.current.title")}
                status={paused ? "warning" : "success"}
                className="live-surface__current"
              >
                {paused ? (
                  <FormFeedback tone="info">{t("liveWorkout.pausedNotice")}</FormFeedback>
                ) : null}
                <SetTimer
                  key={current?.set.id}
                  session={session}
                  workSec={current?.block?.work_sec ?? null}
                  openedAt={openedAt}
                  onWorkDone={() => {
                    atWorkEnd.current = true;
                    setForm.current?.requestSubmit();
                    atWorkEnd.current = false;
                  }}
                  correcting={Boolean(correcting)}
                  disabled={busy || paused}
                  onRestart={() => run({ kind: "restartSetTimer" })}
                />
                {position ? (
                  <CurrentSet
                    formRef={setForm}
                    key={`${position.set.id}:${loadUnit}:${position.set.status}`}
                    position={position}
                    units={unitsOf(position.exercise)}
                    onDistanceUnit={(unit) =>
                      rememberDistanceUnit(distanceExercise(position.exercise), system, unit)
                    }
                    disabled={busy || paused || !loadUnitReady}
                    onCancel={correcting ? () => setCorrectingId(null) : undefined}
                    onRecord={(values) =>
                      run(
                        {
                          kind: "record",
                          setId: position.set.id,
                          payload: values
                            ? {
                                status: "completed",
                                ...values,
                                ...(position.set.rest_sec
                                  ? { rest_sec: position.set.rest_sec }
                                  : {}),
                                ...(atWorkEnd.current ? { at_work_end: true } : {}),
                              }
                            : { status: "skipped" },
                        },
                        () => setCorrectingId(null),
                      )
                    }
                  />
                ) : (
                  <div className="training-empty">
                    {t(
                      session.exercises.length > 0
                        ? "liveWorkout.current.done"
                        : "liveWorkout.current.empty",
                    )}
                  </div>
                )}
                {next ? (
                  <TrainingSummaryCard
                    title={exerciseName(t, next.exercise)}
                    meta={t(
                      next.block ? "liveWorkout.current.nextRound" : "liveWorkout.current.next",
                      { number: next.setNumber, count: next.setCount },
                    )}
                    supporting={
                      valuesSummary(t, next.set.planned, unitsOf(next.exercise)) ||
                      t("liveWorkout.current.noTarget")
                    }
                  />
                ) : null}
              </TrainingPanel>
              {session.intake ? (
                <SessionIntakePanel
                  sessionId={session.id}
                  intake={session.intake}
                  status={session.status}
                  onChanged={(intake) => update({ ...session, intake })}
                />
              ) : null}
            </div>

            <TrainingPanel title={t("liveWorkout.outline.title")} className="live-surface__outline">
              <ol className="stack-list">
                {session.exercises.map((exercise) => {
                  const name = exerciseName(t, exercise);
                  const skipped = exercise.status === "skipped";
                  const hasOpenSets = exercise.sets.some((set) => set.status === "planned");
                  const block = blockStarts.get(exercise.id);
                  return (
                    <li key={exercise.id} className="live-outline__exercise" data-skipped={skipped}>
                      {block ? <TrainingSummaryCard {...blockCardProps(t, block)} /> : null}
                      <div className="live-outline__header">
                        <h3 className="typography-card-title">{name}</h3>
                        {skipped || exercise.source === "added" ? (
                          <span className="typography-supporting text-secondary">
                            {withAddedMark(
                              t,
                              skipped ? t("sessionDetail.skipped") : "",
                              exercise.source,
                            )}
                          </span>
                        ) : null}
                      </div>
                      {exercise.sets.map((set, index) => (
                        <TrainingSummaryCard
                          key={set.id}
                          title={t("sessionDetail.set", { number: index + 1 })}
                          meta={withAddedMark(t, t(SET_META_KEYS[set.status]), set.source)}
                          supporting={setSummary(t, set, unitsOf(exercise))}
                          trailing={
                            set.status !== "planned" && !skipped ? (
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                disabled={busy}
                                aria-label={t("liveWorkout.actions.correctSetOf", {
                                  number: index + 1,
                                  name,
                                })}
                                onClick={() => setCorrectingId(set.id)}
                              >
                                {t("liveWorkout.actions.correct")}
                              </Button>
                            ) : undefined
                          }
                          className={
                            set.id === position?.set.id ? "live-outline__set--current" : undefined
                          }
                        />
                      ))}
                      <FormActions>
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          leadingIcon={<Plus aria-hidden="true" />}
                          disabled={busy}
                          aria-label={t("liveWorkout.actions.addSetTo", { name })}
                          onClick={() =>
                            run({
                              kind: "addSet",
                              exerciseRowId: exercise.id,
                              planned: plannedFromLast(exercise),
                            })
                          }
                        >
                          {t("logSurface.actions.addSet")}
                        </Button>
                        {!skipped && hasOpenSets ? (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            disabled={busy}
                            aria-label={t("liveWorkout.actions.skipExercise", { name })}
                            onClick={() =>
                              run({ kind: "skipExercise", exerciseRowId: exercise.id })
                            }
                          >
                            {t("liveWorkout.actions.skip")}
                          </Button>
                        ) : null}
                      </FormActions>
                    </li>
                  );
                })}
              </ol>
              <ExercisePicker
                catalog={catalog}
                disabled={busy}
                onAdd={(exercise) => addExercise(exercise.id, "end")}
                alternative={
                  current
                    ? {
                        label: t("liveWorkout.actions.addExerciseNow"),
                        onAdd: (exercise) => addExercise(exercise.id, "now"),
                      }
                    : undefined
                }
              />
            </TrainingPanel>
          </div>

          <FinishDialog
            open={finishing}
            session={session}
            busy={finish.isPending}
            error={finish.isError ? t(errorMessageKey(finish.error)) : null}
            onChoose={chooseFinish}
            onClose={() => {
              finish.reset();
              setFinishing(false);
            }}
          />
        </>
      )}
    </section>
  );
};

export default LiveWorkout;
