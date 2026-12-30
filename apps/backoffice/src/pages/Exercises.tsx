import type React from "react";
import { useRef, useState } from "react";
import { isAxiosError } from "axios";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Checkbox, InputControl, SelectControl, TextareaControl } from "@fitvibe/ui";
import { useUiText } from "../i18n/ui";
import {
  DISTANCE_PROFILES,
  globalExercisesApi,
  type GlobalExercise,
  type GlobalExerciseRequest,
} from "../services/api";
import { Button } from "../components/ui/Button";
import { DataTable } from "../components/ui/DataTable";
import { Field } from "../components/ui/Field";
import { Pager } from "../components/ui/Pager";

const DUPLICATE_STATUS = 409;
const EXERCISES_PER_PAGE = 25;

/** The server enforces the same bounds. */
const EXERCISE_LIMITS = {
  text: 120,
  description: 2000,
  estimateMin: 0.1,
  metMax: 30,
  secondsPerRepMax: 120,
} as const;

const DESCRIPTION_ROWS = 4;

const EMPTY_FORM = {
  name: "",
  typeCode: "",
  muscleGroup: "",
  equipment: "",
  tags: "",
  description: "",
  met: "",
  secondsPerRep: "",
  distanceProfile: "",
};
type ExerciseForm = typeof EMPTY_FORM;

const formOf = (exercise: GlobalExercise): ExerciseForm => ({
  name: exercise.name,
  typeCode: exercise.type_code ?? "",
  muscleGroup: exercise.muscle_group ?? "",
  equipment: exercise.equipment ?? "",
  tags: exercise.tags.join(", "),
  description: exercise.description_en ?? "",
  met: String(exercise.met_value ?? ""),
  secondsPerRep: String(exercise.seconds_per_rep ?? ""),
  distanceProfile: exercise.distance_profile ?? "",
});

const optionalText = (value: string) => value.trim() || null;
const optionalNumber = (value: string) => (value.trim() === "" ? null : Number(value));

const requestOf = (form: ExerciseForm): GlobalExerciseRequest => ({
  name: form.name.trim(),
  type_code: form.typeCode,
  muscle_group: optionalText(form.muscleGroup),
  equipment: optionalText(form.equipment),
  tags: form.tags
    .split(",")
    .map((tag) => tag.trim())
    .filter(Boolean),
  description_en: optionalText(form.description),
  met_value: optionalNumber(form.met),
  seconds_per_rep: optionalNumber(form.secondsPerRep),
  distance_profile: DISTANCE_PROFILES.find((profile) => profile === form.distanceProfile) ?? null,
});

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

  const types = useQuery({
    queryKey: ["exercise-types"],
    queryFn: globalExercisesApi.types,
    staleTime: Infinity,
  });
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
  const typeName = (code: string | null) =>
    types.data?.find((type) => type.code === code)?.name ?? code ?? "–";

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

  const rows = (exercises.data?.data ?? []).map((exercise) => ({
    id: exercise.id,
    cells: [
      exercise.name,
      typeName(exercise.type_code),
      exercise.muscle_group ?? "–",
      exercise.equipment ?? "–",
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

  const textField = (
    key: "name" | "muscleGroup" | "equipment" | "tags",
    options: { required?: boolean; maxLength?: number } = {},
  ) => (
    <Field label={t(`exercises.${key}`)}>
      <InputControl
        {...options}
        value={form[key]}
        onChange={(event) => set({ [key]: event.target.value })}
      />
    </Field>
  );
  const estimateField = (key: "met" | "secondsPerRep", max: number) => (
    <Field label={t(`exercises.${key}`)}>
      <InputControl
        type="number"
        step="any"
        min={EXERCISE_LIMITS.estimateMin}
        max={max}
        value={form[key]}
        onChange={(event) => set({ [key]: event.target.value })}
      />
    </Field>
  );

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
              t("exercises.muscleGroup"),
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
            save.mutate({ id: editing?.id ?? null, body: requestOf(form) });
          }}
        >
          <h2 ref={formHeading} tabIndex={-1}>
            {editing ? t("exercises.editNamed", { name: editing.name }) : t("exercises.add")}
          </h2>
          <p>{t("exercises.help")}</p>
          {textField("name", { required: true, maxLength: EXERCISE_LIMITS.text })}
          <Field label={t("exercises.type")}>
            <SelectControl
              required
              value={form.typeCode}
              onChange={(event) => set({ typeCode: event.target.value })}
            >
              <option value="">{t("exercises.pickType")}</option>
              {(types.data ?? []).map((type) => (
                <option key={type.code} value={type.code}>
                  {type.name}
                </option>
              ))}
            </SelectControl>
          </Field>
          {types.isError ? <p role="alert">{t("exercises.typesError")}</p> : null}
          {textField("muscleGroup", { maxLength: EXERCISE_LIMITS.text })}
          {textField("equipment", { maxLength: EXERCISE_LIMITS.text })}
          {textField("tags")}
          <Field label={t("exercises.description")}>
            <TextareaControl
              rows={DESCRIPTION_ROWS}
              maxLength={EXERCISE_LIMITS.description}
              value={form.description}
              onChange={(event) => set({ description: event.target.value })}
            />
          </Field>
          {estimateField("met", EXERCISE_LIMITS.metMax)}
          {estimateField("secondsPerRep", EXERCISE_LIMITS.secondsPerRepMax)}
          <Field label={t("exercises.distanceProfile")}>
            <SelectControl
              value={form.distanceProfile}
              onChange={(event) => set({ distanceProfile: event.target.value })}
            >
              <option value="">{t("exercises.distanceProfile.none")}</option>
              {DISTANCE_PROFILES.map((profile) => (
                <option key={profile} value={profile}>
                  {t(`exercises.distanceProfile.${profile}`)}
                </option>
              ))}
            </SelectControl>
          </Field>
          {save.isError ? (
            <p role="alert">
              {isAxiosError(save.error) && save.error.response?.status === DUPLICATE_STATUS
                ? t("exercises.duplicate")
                : t("exercises.saveError")}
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
