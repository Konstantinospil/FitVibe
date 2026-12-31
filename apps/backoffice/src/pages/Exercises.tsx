import type React from "react";
import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BODY_PARTS, Checkbox, InputControl, TextareaControl, VIBE_CODES } from "@fitvibe/ui";
import {
  ChoiceControl,
  ChoicesControl,
  EQUIPMENT,
  EXERCISE_MEASURES,
} from "@fitvibe/ui/exercise-form";
import { useUiText } from "../i18n/ui";
import {
  apiErrorCode,
  DISTANCE_PROFILES,
  globalExercisesApi,
  type GlobalExercise,
  type GlobalExerciseRequest,
} from "../services/api";
import { Button } from "../components/ui/Button";
import { DataTable } from "../components/ui/DataTable";
import { Field } from "../components/ui/Field";
import { Pager } from "../components/ui/Pager";

/** Texts for what the server refuses. */
const REFUSALS: Record<string, string> = {
  EXERCISE_DUPLICATE: "exercises.duplicate",
  EXERCISE_MEASURE_IN_USE: "exercises.measureInUse",
};
const EXERCISES_PER_PAGE = 25;

/** The server enforces the same bounds. */
const EXERCISE_LIMITS = {
  text: 120,
  description: 2000,
} as const;

const DESCRIPTION_ROWS = 4;

/** The form's values: an exercise whose type and main Vibe may still be open. */
type ExerciseForm = Omit<GlobalExerciseRequest, "measure" | "main_vibe"> & {
  measure: GlobalExercise["measure"] | null;
  main_vibe: GlobalExercise["main_vibe"] | null;
};

const EMPTY_FORM: ExerciseForm = {
  name: "",
  measure: null,
  main_vibe: null,
  second_vibe: null,
  main_body_part: null,
  auxiliary_body_part: null,
  equipment: [],
  description_en: null,
  distance_profile: null,
};

const formOf = (exercise: GlobalExercise): ExerciseForm => ({
  name: exercise.name,
  measure: exercise.measure,
  main_vibe: exercise.main_vibe,
  second_vibe: exercise.second_vibe,
  main_body_part: exercise.main_body_part,
  auxiliary_body_part: exercise.auxiliary_body_part,
  equipment: exercise.equipment,
  description_en: exercise.description_en,
  distance_profile: exercise.distance_profile,
});

/** The request, or null while a required value is missing. */
function requestOf(form: ExerciseForm): GlobalExerciseRequest | null {
  const { measure, main_vibe } = form;
  if (!measure || !main_vibe) {
    return null;
  }
  return {
    ...form,
    name: form.name.trim(),
    measure,
    main_vibe,
    description_en: form.description_en?.trim() || null,
    // Only a distance has units of its own.
    distance_profile: measure === "distance_duration" ? form.distance_profile : null,
  };
}

/** The exercises every athlete can use: add, edit and archive (US-2.4). */
const ExercisesPage: React.FC = () => {
  const t = useUiText();
  const queryClient = useQueryClient();
  const formHeading = useRef<HTMLHeadingElement>(null);
  const [search, setSearch] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [archived, setArchived] = useState(false);
  const [page, setPage] = useState(0);
  const [editing, setEditing] = useState<GlobalExercise | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const set = (patch: Partial<ExerciseForm>) => setForm((current) => ({ ...current, ...patch }));

  const exercises = useQuery({
    queryKey: ["global-exercises", appliedSearch, archived, page],
    queryFn: () =>
      globalExercisesApi.list({
        q: appliedSearch || undefined,
        include_archived: archived,
        limit: EXERCISES_PER_PAGE,
        offset: page * EXERCISES_PER_PAGE,
      }),
    placeholderData: (previous) => previous,
  });

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["global-exercises"] });
  const save = useMutation({
    mutationFn: (input: { id: string | null; body: GlobalExerciseRequest }) =>
      input.id
        ? globalExercisesApi.update(input.id, input.body)
        : globalExercisesApi.create(input.body),
    onSuccess: async () => {
      setEditing(null);
      setForm(EMPTY_FORM);
      await refresh();
    },
  });
  const archive = useMutation({
    mutationFn: (exercise: GlobalExercise) => globalExercisesApi.archive(exercise.id),
    onSuccess: async (_result, exercise) => {
      if (editing?.id === exercise.id) {
        setEditing(null);
        setForm(EMPTY_FORM);
      }
      // The last exercise of a later page is gone from the active list.
      if (!archived && page > 0 && exercises.data?.data.length === 1) {
        setPage(page - 1);
      }
      await refresh();
    },
  });

  const edit = (exercise: GlobalExercise | null) => {
    save.reset();
    setEditing(exercise);
    setForm(exercise ? formOf(exercise) : EMPTY_FORM);
    formHeading.current?.focus();
  };

  const namesOf = (list: string, values: Array<string | null>) =>
    values.flatMap((value) => (value ? [t(`exercises.${list}.${value}`)] : [])).join(", ") || "–";

  const rows = (exercises.data?.data ?? []).map((exercise) => ({
    id: exercise.id,
    cells: [
      exercise.name,
      t(`exercises.measures.${exercise.measure}`),
      namesOf("vibes", [exercise.main_vibe, exercise.second_vibe]),
      namesOf("bodyParts", [exercise.main_body_part, exercise.auxiliary_body_part]),
      namesOf("equipment", exercise.equipment),
      exercise.archived_at ? (
        t("exercises.archived")
      ) : (
        <div className="flex flex--gap-sm">
          <Button
            variant="secondary"
            size="sm"
            aria-label={t("exercises.editNamed", { name: exercise.name })}
            onClick={() => edit(exercise)}
          >
            {t("exercises.edit")}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            disabled={archive.isPending}
            aria-label={t("exercises.archiveNamed", { name: exercise.name })}
            onClick={() => {
              if (window.confirm(t("exercises.archiveConfirm", { name: exercise.name }))) {
                archive.mutate(exercise);
              }
            }}
          >
            {t("exercises.archive")}
          </Button>
        </div>
      ),
    ] as const,
  }));

  return (
    <div className="grid grid--gap-md">
      <h1>{t("exercises.title")}</h1>
      <form
        role="search"
        className="grid grid--gap-sm"
        onSubmit={(event) => {
          event.preventDefault();
          setPage(0);
          setAppliedSearch(search.trim());
        }}
      >
        <Field label={t("exercises.search")}>
          <InputControl
            type="search"
            maxLength={EXERCISE_LIMITS.text}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </Field>
        <Checkbox
          checked={archived}
          label={t("exercises.showArchived")}
          onChange={(event) => {
            setPage(0);
            setArchived(event.target.checked);
          }}
        />
        <Button type="submit" variant="secondary">
          {t("exercises.searchAction")}
        </Button>
      </form>

      {exercises.isLoading ? <p>{t("common.loading")}</p> : null}
      {exercises.isError ? <p role="alert">{t("exercises.loadError")}</p> : null}
      {archive.isError ? <p role="alert">{t("exercises.archiveError")}</p> : null}
      {exercises.data ? (
        <>
          <p role="status">{t("exercises.count", { count: exercises.data.total })}</p>
          <DataTable
            columns={[
              t("exercises.name"),
              t("exercises.type"),
              t("exercises.vibes"),
              t("exercises.bodyParts"),
              t("exercises.equipment"),
              t("exercises.actions"),
            ]}
            rows={rows}
          />
          <Pager
            page={page}
            pageSize={EXERCISES_PER_PAGE}
            total={exercises.data.total}
            onChange={setPage}
          />
        </>
      ) : null}

      {/* The form waits for the list above it, so it never jumps down. */}
      {exercises.isLoading ? null : (
        <form
          className="grid grid--gap-sm"
          onSubmit={(event) => {
            event.preventDefault();
            const body = requestOf(form);
            if (body) {
              save.mutate({ id: editing?.id ?? null, body });
            }
          }}
        >
          <h2 ref={formHeading} tabIndex={-1}>
            {editing ? t("exercises.editNamed", { name: editing.name }) : t("exercises.add")}
          </h2>
          <p>{t("exercises.help")}</p>
          <Field label={t("exercises.name")}>
            <InputControl
              required
              maxLength={EXERCISE_LIMITS.text}
              value={form.name}
              onChange={(event) => set({ name: event.target.value })}
            />
          </Field>
          <Field label={t("exercises.type")}>
            <ChoiceControl
              options={EXERCISE_MEASURES}
              value={form.measure}
              onChange={(measure) => set({ measure })}
              optionLabel={(option) => t(`exercises.measures.${option}`)}
              emptyLabel={t("exercises.choose")}
              required
            />
          </Field>
          {form.measure === "distance_duration" ? (
            <Field label={t("exercises.distanceProfile")}>
              <ChoiceControl
                options={DISTANCE_PROFILES}
                value={form.distance_profile}
                onChange={(distance_profile) => set({ distance_profile })}
                optionLabel={(option) => t(`exercises.distanceProfile.${option}`)}
                emptyLabel={t("exercises.distanceProfile.none")}
              />
            </Field>
          ) : null}
          <Field label={t("exercises.mainVibe")}>
            <ChoiceControl
              options={VIBE_CODES}
              value={form.main_vibe}
              onChange={(main_vibe) =>
                set({
                  main_vibe,
                  second_vibe: form.second_vibe === main_vibe ? null : form.second_vibe,
                })
              }
              optionLabel={(option) => t(`exercises.vibes.${option}`)}
              emptyLabel={t("exercises.choose")}
              required
            />
          </Field>
          <Field label={t("exercises.secondVibe")}>
            <ChoiceControl
              options={VIBE_CODES.filter((vibe) => vibe !== form.main_vibe)}
              value={form.second_vibe}
              onChange={(second_vibe) => set({ second_vibe })}
              optionLabel={(option) => t(`exercises.vibes.${option}`)}
              emptyLabel={t("exercises.none")}
            />
          </Field>
          <Field label={t("exercises.mainBodyPart")}>
            <ChoiceControl
              options={BODY_PARTS}
              value={form.main_body_part}
              onChange={(main_body_part) =>
                set({
                  main_body_part,
                  auxiliary_body_part:
                    form.auxiliary_body_part === main_body_part ? null : form.auxiliary_body_part,
                })
              }
              optionLabel={(option) => t(`exercises.bodyParts.${option}`)}
              emptyLabel={t("exercises.none")}
            />
          </Field>
          <Field label={t("exercises.auxiliaryBodyPart")}>
            <ChoiceControl
              options={BODY_PARTS.filter((part) => part !== form.main_body_part)}
              value={form.auxiliary_body_part}
              onChange={(auxiliary_body_part) => set({ auxiliary_body_part })}
              optionLabel={(option) => t(`exercises.bodyParts.${option}`)}
              emptyLabel={t("exercises.none")}
            />
          </Field>
          <div className="grid grid--gap-sm">
            <span>{t("exercises.equipment")}</span>
            <ChoicesControl
              options={EQUIPMENT}
              value={form.equipment}
              onChange={(equipment) => set({ equipment })}
              optionLabel={(option) => t(`exercises.equipment.${option}`)}
              addLabel={t("exercises.addEquipment")}
              removeLabel={(option) =>
                t("exercises.removeEquipment", { name: t(`exercises.equipment.${option}`) })
              }
            />
          </div>
          <Field label={t("exercises.description")}>
            <TextareaControl
              rows={DESCRIPTION_ROWS}
              maxLength={EXERCISE_LIMITS.description}
              value={form.description_en ?? ""}
              onChange={(event) => set({ description_en: event.target.value })}
            />
          </Field>
          {save.isError ? (
            <p role="alert">
              {t(REFUSALS[apiErrorCode(save.error) ?? ""] ?? "exercises.saveError")}
            </p>
          ) : null}
          {save.isSuccess ? <p role="status">{t("exercises.saved")}</p> : null}
          <div className="flex flex--gap-sm">
            <Button type="submit" disabled={save.isPending}>
              {editing ? t("exercises.save") : t("exercises.add")}
            </Button>
            {editing ? (
              <Button variant="ghost" disabled={save.isPending} onClick={() => edit(null)}>
                {t("common.cancel")}
              </Button>
            ) : null}
          </div>
        </form>
      )}
    </div>
  );
};

export default ExercisesPage;
