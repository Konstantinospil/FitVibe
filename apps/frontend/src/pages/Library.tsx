import type React from "react";
import { Suspense, lazy, useCallback, useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Archive, Eye, Pencil, PersonStanding, Plus } from "lucide-react";
import { Button, InputControl } from "@fitvibe/ui";
import { ChoiceControl, EQUIPMENT, EXERCISE_MEASURES } from "@fitvibe/ui/exercise-form";
import { useTranslation } from "react-i18next";
import { useNavigate, useSearchParams } from "react-router-dom";
import { deleteExercise, listExercises, type Exercise } from "../services/api";
import ExerciseCreator from "../components/composites/ExerciseCreator";
import { FormActions } from "../components/composites/FormStack";
import { Modal } from "../components/composites/Modal";
import { Pager } from "../components/composites/Pager";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { RetryErrorPanel, StatusPanel } from "../components/composites/StatusPanel";
import { TrainingPanel, TrainingSummaryCard } from "../components/composites/TrainingSurface";
import { LazyWorkoutEditor } from "../components/composites/LazyWorkoutEditor";
import OptionSwitch from "../components/composites/OptionSwitch";
import { BODY_AREAS, bodyAreaNameKey, type BodyArea } from "../constants/bodyAreas";
import { equipmentNameKey, measureNameKey } from "../constants/exerciseTerms";
import { VIBE_KEYS, vibeNameKey, type VibeKey } from "../constants/vibes";
import { useCurrentUserId } from "../lib/auth/useCurrentUserId";
import { logger } from "../utils/logger";

// Downloaded when their tab opens, so they stay out of the Library's first load.
const LibraryWorkouts = lazy(async () => ({
  default: (await import("../components/composites/LibraryWorkouts")).LibraryWorkouts,
}));
const LibraryBookmarks = lazy(async () => ({
  default: (await import("../components/composites/LibraryBookmarks")).LibraryBookmarks,
}));

const BodyMapDialog = lazy(async () => ({
  default: (await import("../components/composites/BodyMapDialog")).BodyMapDialog,
}));

const PAGE_SIZE = 20;

/** The Library's tabs; `?tab=workouts` (LIBRARY_WORKOUTS_PATH) opens the saved workouts (ADR-052). */
const LIBRARY_TABS = ["exercises", "workouts", "bookmarks"] as const;
type LibraryTab = (typeof LIBRARY_TABS)[number];

const isLibraryTab = (value: string | null): value is LibraryTab =>
  (LIBRARY_TABS as readonly (string | null)[]).includes(value);

const Library: React.FC = () => {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const userId = useCurrentUserId();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedTab = searchParams.get("tab");
  const tab: LibraryTab = isLibraryTab(requestedTab) ? requestedTab : "exercises";
  const chooseTab = (next: LibraryTab) =>
    setSearchParams(next === "exercises" ? {} : { tab: next }, { replace: true });
  const [search, setSearch] = useState("");
  const [measure, setMeasure] = useState<Exercise["measure"] | null>(null);
  const [vibe, setVibe] = useState<VibeKey | null>(null);
  const [bodyArea, setBodyArea] = useState<BodyArea | null>(null);
  const [bodyMapOpen, setBodyMapOpen] = useState(false);
  // Stable: the dialog moves the focus again whenever its close handler changes.
  const closeBodyMap = useCallback(() => setBodyMapOpen(false), []);
  const [equipment, setEquipment] = useState<Exercise["equipment"][number] | null>(null);
  const [offset, setOffset] = useState(0);
  const [creatorExercise, setCreatorExercise] = useState<Exercise | null | undefined>(undefined);
  const [detail, setDetail] = useState<Exercise | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<Exercise | null>(null);
  const [workoutExercise, setWorkoutExercise] = useState<Exercise | null | undefined>(undefined);
  const [archiving, setArchiving] = useState(false);
  const [archiveFailed, setArchiveFailed] = useState(false);
  // SSR markup can be visible before its event handlers have hydrated. Expose
  // readiness only after React has committed this interactive Library surface.
  const [clientHydrated, setClientHydrated] = useState(false);

  useEffect(() => {
    setClientHydrated(true);
  }, []);

  const exercises = useQuery({
    queryKey: ["library", "exercises", search, measure, vibe, bodyArea, equipment, offset],
    enabled: tab === "exercises",
    queryFn: () =>
      listExercises({
        q: search.trim() || undefined,
        measure: measure ?? undefined,
        vibe: vibe ?? undefined,
        body_part: bodyArea ?? undefined,
        equipment: equipment ?? undefined,
        limit: PAGE_SIZE,
        offset,
      }),
  });

  useEffect(() => {
    if (exercises.error) {
      logger.apiError(
        "Failed to load Library exercises",
        exercises.error,
        "/api/v1/exercises",
        "GET",
      );
    }
  }, [exercises.error]);

  useEffect(() => {
    setOffset(0);
  }, [search, measure, vibe, bodyArea, equipment]);

  const source = (exercise: Exercise) =>
    exercise.owner_id === null ? "global" : exercise.owner_id === userId ? "mine" : "public";

  /** Type, Vibes, body parts and equipment, the main ones first. */
  const summaryOf = (exercise: Exercise) =>
    [
      measureNameKey(exercise.measure),
      vibeNameKey(exercise.main_vibe),
      exercise.second_vibe && vibeNameKey(exercise.second_vibe),
      exercise.main_body_part && bodyAreaNameKey(exercise.main_body_part),
      exercise.auxiliary_body_part && bodyAreaNameKey(exercise.auxiliary_body_part),
      ...exercise.equipment.map(equipmentNameKey),
    ]
      .flatMap((key) => (key ? [t(key)] : []))
      .join(" · ");

  const refresh = () =>
    queryClient.invalidateQueries({
      queryKey: ["library", "exercises"],
    });

  const archive = async () => {
    if (!archiveTarget || archiving) {
      return;
    }

    setArchiving(true);
    setArchiveFailed(false);
    try {
      await deleteExercise(archiveTarget.id);
      setArchiveTarget(null);
      await refresh();
    } catch (error) {
      setArchiveFailed(true);
      logger.apiError(
        "Failed to archive a Library exercise",
        error,
        `/api/v1/exercises/${archiveTarget.id}`,
        "DELETE",
      );
    } finally {
      setArchiving(false);
    }
  };

  const data = exercises.data?.data ?? [];
  const total = exercises.data?.total ?? 0;
  const hasNext = offset + data.length < total;

  return (
    <section
      className="training-page"
      aria-labelledby="library-title"
      data-app-surface="library"
      data-client-hydrated={clientHydrated ? "true" : "false"}
    >
      <div data-component="library-header">
        <div>
          <h1 id="library-title">{t("librarySurface.title")}</h1>
          <p>{t("librarySurface.description")}</p>
        </div>

        <FormActions data-slot="library-actions">
          <Button
            variant="secondary"
            leadingIcon={<Plus />}
            onClick={() => setWorkoutExercise(null)}
          >
            {t("librarySurface.actions.createWorkout")}
          </Button>
          <Button leadingIcon={<Plus />} onClick={() => setCreatorExercise(null)}>
            {t("librarySurface.actions.createExercise")}
          </Button>
        </FormActions>
      </div>

      <OptionSwitch
        options={LIBRARY_TABS}
        value={tab}
        onChange={chooseTab}
        label={t("librarySurface.tabsLabel")}
        optionLabel={(option) => t(`librarySurface.sections.${option}`)}
      />

      {tab === "exercises" ? null : (
        <Suspense fallback={<StatusPanel kind="loading">{t("common.loading")}</StatusPanel>}>
          {tab === "workouts" ? <LibraryWorkouts /> : <LibraryBookmarks />}
        </Suspense>
      )}

      {tab === "exercises" ? (
        <>
          <TrainingPanel title={t("librarySurface.sections.search")}>
            <div data-component="library-filter-grid">
              <label className="form-label">
                <span className="form-label-text">{t("librarySurface.filters.search")}</span>
                <InputControl value={search} onChange={(e) => setSearch(e.target.value)} />
              </label>

              <label className="form-label">
                <span className="form-label-text">{t("librarySurface.filters.measure")}</span>
                <ChoiceControl
                  options={EXERCISE_MEASURES}
                  value={measure}
                  onChange={setMeasure}
                  optionLabel={(option) => t(measureNameKey(option))}
                  emptyLabel={t("librarySurface.filters.allMeasures")}
                />
              </label>

              <label className="form-label">
                <span className="form-label-text">{t("librarySurface.filters.vibe")}</span>
                <ChoiceControl
                  options={VIBE_KEYS}
                  value={vibe}
                  onChange={setVibe}
                  optionLabel={(option) => t(vibeNameKey(option))}
                  emptyLabel={t("librarySurface.filters.allVibes")}
                />
              </label>

              <label className="form-label">
                <span className="form-label-text">{t("librarySurface.filters.bodyArea")}</span>
                <ChoiceControl
                  options={BODY_AREAS}
                  value={bodyArea}
                  onChange={setBodyArea}
                  optionLabel={(option) => t(bodyAreaNameKey(option))}
                  emptyLabel={t("librarySurface.filters.allAreas")}
                />
              </label>

              <label className="form-label">
                <span className="form-label-text">{t("librarySurface.filters.equipment")}</span>
                <ChoiceControl
                  options={EQUIPMENT}
                  value={equipment}
                  onChange={setEquipment}
                  optionLabel={(option) => t(equipmentNameKey(option))}
                  emptyLabel={t("librarySurface.filters.allEquipment")}
                />
              </label>
            </div>
            <FormActions>
              <Button
                size="sm"
                variant="secondary"
                leadingIcon={<PersonStanding />}
                onClick={() => setBodyMapOpen(true)}
              >
                {t("bodyMap.open")}
              </Button>
            </FormActions>
          </TrainingPanel>

          <TrainingPanel title={t("librarySurface.sections.exercises")}>
            {exercises.isError ? (
              <RetryErrorPanel
                message={t("librarySurface.states.error")}
                retryLabel={t("actions.retry")}
                onRetry={() => void exercises.refetch()}
                isRetrying={exercises.isFetching}
              />
            ) : exercises.isLoading ? (
              <div className="training-empty">{t("librarySurface.states.loading")}</div>
            ) : data.length === 0 ? (
              <div className="training-empty">{t("librarySurface.states.noResults")}</div>
            ) : (
              <>
                <div data-component="library-result-grid">
                  {data.map((exercise) => (
                    <TrainingSummaryCard
                      key={exercise.id}
                      title={exercise.name}
                      meta={t(`librarySurface.source.${source(exercise)}`)}
                      supporting={summaryOf(exercise)}
                      trailing={
                        <FormActions data-slot="library-card-actions">
                          <Button
                            size="sm"
                            variant="ghost"
                            leadingIcon={<Eye />}
                            onClick={() => setDetail(exercise)}
                          >
                            {t("librarySurface.actions.details")}
                          </Button>

                          <Button
                            size="sm"
                            variant="secondary"
                            leadingIcon={<Plus />}
                            onClick={() => setWorkoutExercise(exercise)}
                          >
                            {t("librarySurface.actions.addToWorkout")}
                          </Button>

                          {exercise.owner_id === userId ? (
                            <>
                              <Button
                                size="sm"
                                variant="ghost"
                                leadingIcon={<Pencil />}
                                onClick={() => setCreatorExercise(exercise)}
                              >
                                {t("librarySurface.actions.edit")}
                              </Button>
                              <Button
                                size="sm"
                                variant="danger"
                                leadingIcon={<Archive />}
                                onClick={() => setArchiveTarget(exercise)}
                              >
                                {t("librarySurface.actions.archive")}
                              </Button>
                            </>
                          ) : null}
                        </FormActions>
                      }
                    />
                  ))}
                </div>

                <Pager
                  offset={offset}
                  pageSize={PAGE_SIZE}
                  hasNext={hasNext}
                  onChange={setOffset}
                />
              </>
            )}
          </TrainingPanel>
        </>
      ) : null}

      {bodyMapOpen ? (
        <Suspense fallback={null}>
          <BodyMapDialog value={bodyArea} onChange={setBodyArea} onClose={closeBodyMap} />
        </Suspense>
      ) : null}

      <ExerciseCreator
        open={creatorExercise !== undefined}
        exercise={creatorExercise ?? null}
        onClose={() => setCreatorExercise(undefined)}
        onSaved={() => void refresh()}
      />

      <LazyWorkoutEditor
        open={workoutExercise !== undefined}
        initialExercise={workoutExercise ?? null}
        onClose={() => setWorkoutExercise(undefined)}
        onSaved={(saved) => {
          void queryClient.invalidateQueries({ queryKey: ["calendar"] });
          if (saved.status === "in_progress") {
            void navigate(`/sessions/${saved.id}`);
          }
        }}
      />

      <Modal open={Boolean(detail)} onClose={() => setDetail(null)} title={detail?.name ?? ""}>
        {detail ? (
          <div data-component="library-detail">
            <div>{t(`librarySurface.source.${source(detail)}`)}</div>
            <div>{summaryOf(detail)}</div>
            <div>{detail.description_en || t("librarySurface.details.noDescription")}</div>
          </div>
        ) : null}
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(archiveTarget)}
        title={t("librarySurface.archive.title")}
        message={t("librarySurface.archive.description", {
          name: archiveTarget?.name ?? "",
        })}
        confirmLabel={t("librarySurface.actions.confirmArchive")}
        cancelLabel={t("librarySurface.actions.cancel")}
        variant="danger"
        isConfirming={archiving}
        error={archiveFailed ? t("librarySurface.archive.error") : null}
        onConfirm={() => void archive()}
        onCancel={() => {
          setArchiveFailed(false);
          setArchiveTarget(null);
        }}
      />
    </section>
  );
};

export default Library;
