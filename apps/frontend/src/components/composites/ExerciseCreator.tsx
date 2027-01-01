import type React from "react";
import { useEffect, useState } from "react";
import { Button, Checkbox, InputControl, TextareaControl } from "@fitvibe/ui";
import {
  ChoiceControl,
  ChoicesControl,
  EQUIPMENT,
  EXERCISE_MEASURES,
} from "@fitvibe/ui/exercise-form";
import { useTranslation } from "react-i18next";
import {
  createExercise,
  updateExercise,
  type CreateExerciseRequest,
  type Exercise,
} from "../../services/api";
import { PROFILES_WITH_OWN_UNITS, profileUnits } from "../../lib/units/distance";
import { BODY_AREAS, bodyAreaNameKey } from "../../constants/bodyAreas";
import { equipmentNameKey, measureNameKey } from "../../constants/exerciseTerms";
import { VIBE_KEYS, vibeNameKey } from "../../constants/vibes";
import { apiErrorCode } from "../../services/httpApi";
import { logger } from "../../utils/logger";
import { Modal } from "./Modal";

export interface ExerciseCreatorProps {
  open: boolean;
  exercise?: Exercise | null;
  onClose: () => void;
  onSaved?: (exercise: Exercise) => void;
}

/** The form's values: an exercise whose type and main Vibe may still be open. */
type ExerciseForm = Omit<
  CreateExerciseRequest,
  "measure" | "main_vibe" | "equipment" | "description_en" | "description_de"
> & {
  measure: Exercise["measure"] | null;
  main_vibe: Exercise["main_vibe"] | null;
  equipment: Exercise["equipment"];
  description_en: string;
};

const formOf = (exercise: Exercise | null): ExerciseForm => ({
  name: exercise?.name ?? "",
  measure: exercise?.measure ?? null,
  main_vibe: exercise?.main_vibe ?? null,
  second_vibe: exercise?.second_vibe ?? null,
  main_body_part: exercise?.main_body_part ?? null,
  auxiliary_body_part: exercise?.auxiliary_body_part ?? null,
  equipment: exercise?.equipment ?? [],
  distance_profile: exercise?.distance_profile ?? null,
  description_en: exercise?.description_en ?? "",
  is_public: exercise?.is_public ?? false,
});

const ExerciseCreator: React.FC<ExerciseCreatorProps> = ({
  open,
  exercise = null,
  onClose,
  onSaved,
}) => {
  const { t } = useTranslation();
  const [form, setForm] = useState(() => formOf(exercise));
  const set = (patch: Partial<ExerciseForm>) => setForm((current) => ({ ...current, ...patch }));
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      return;
    }
    setSaveError(null);
    setForm(formOf(exercise));
  }, [exercise, open]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const { measure, main_vibe } = form;
    if (!form.name.trim() || !measure || !main_vibe) {
      setSaveError(t("exerciseLibrary.creator.errors.required"));
      return;
    }

    const payload: CreateExerciseRequest = {
      ...form,
      name: form.name.trim(),
      measure,
      main_vibe,
      description_en: form.description_en.trim() || null,
      // Only a distance has units of its own.
      distance_profile: measure === "distance_duration" ? form.distance_profile : null,
    };

    setSaving(true);
    setSaveError(null);
    try {
      const saved = exercise
        ? await updateExercise(exercise.id, payload)
        : await createExercise(payload);
      onSaved?.(saved);
      onClose();
    } catch (error) {
      logger.apiError(
        "Failed to save exercise",
        error,
        exercise ? `/api/v1/exercises/${exercise.id}` : "/api/v1/exercises",
        exercise ? "PUT" : "POST",
      );
      const reason =
        apiErrorCode(error) === "EXERCISE_MEASURE_IN_USE"
          ? "measureInUse"
          : exercise
            ? "update"
            : "create";
      setSaveError(t(`exerciseLibrary.creator.errors.${reason}`));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      width="lg"
      title={
        exercise ? t("exerciseLibrary.creator.titleEdit") : t("exerciseLibrary.creator.titleCreate")
      }
      description={t("exerciseLibrary.creator.description")}
      closeLabel={t("librarySurface.actions.close")}
      footer={
        <>
          <Button type="button" variant="ghost" onClick={onClose} disabled={saving}>
            {t("librarySurface.actions.cancel")}
          </Button>
          <Button type="submit" form="exercise-creator-form" isLoading={saving}>
            {t("librarySurface.actions.save")}
          </Button>
        </>
      }
    >
      <form
        id="exercise-creator-form"
        data-component="exercise-creator-form"
        onSubmit={(event) => void submit(event)}
      >
        {saveError ? (
          <div className="training-error" role="alert">
            {saveError}
          </div>
        ) : null}

        <label className="form-label">
          <span className="form-label-text">{t("exerciseLibrary.creator.fields.name")}</span>
          <InputControl
            value={form.name}
            onChange={(event) => set({ name: event.target.value })}
            required
            disabled={saving}
          />
        </label>

        <label className="form-label">
          <span className="form-label-text">{t("exerciseLibrary.creator.fields.measure")}</span>
          <ChoiceControl
            options={EXERCISE_MEASURES}
            value={form.measure}
            onChange={(measure) => set({ measure })}
            optionLabel={(option) => t(measureNameKey(option))}
            emptyLabel={t("exerciseLibrary.creator.fields.choose")}
            required
            disabled={saving}
          />
        </label>

        {form.measure === "distance_duration" ? (
          <label className="form-label">
            <span className="form-label-text">{t("logSurface.fields.distanceUnit")}</span>
            <ChoiceControl
              options={PROFILES_WITH_OWN_UNITS}
              value={form.distance_profile ?? null}
              onChange={(distance_profile) => set({ distance_profile })}
              optionLabel={profileUnits}
              emptyLabel={profileUnits(null)}
              disabled={saving}
            />
          </label>
        ) : null}

        <label className="form-label">
          <span className="form-label-text">{t("exerciseLibrary.creator.fields.mainVibe")}</span>
          <ChoiceControl
            options={VIBE_KEYS}
            value={form.main_vibe}
            onChange={(main_vibe) =>
              set({
                main_vibe,
                second_vibe: form.second_vibe === main_vibe ? null : form.second_vibe,
              })
            }
            optionLabel={(option) => t(vibeNameKey(option))}
            emptyLabel={t("exerciseLibrary.creator.fields.choose")}
            required
            disabled={saving}
          />
        </label>

        <label className="form-label">
          <span className="form-label-text">{t("exerciseLibrary.creator.fields.secondVibe")}</span>
          <ChoiceControl
            options={VIBE_KEYS.filter((vibe) => vibe !== form.main_vibe)}
            value={form.second_vibe ?? null}
            onChange={(second_vibe) => set({ second_vibe })}
            optionLabel={(option) => t(vibeNameKey(option))}
            emptyLabel={t("exerciseLibrary.creator.fields.none")}

            disabled={saving}
          />
        </label>

        <label className="form-label">
          <span className="form-label-text">
            {t("exerciseLibrary.creator.fields.mainBodyPart")}
          </span>
          <ChoiceControl
            options={BODY_AREAS}
            value={form.main_body_part ?? null}
            onChange={(main_body_part) =>
              set({
                main_body_part,
                auxiliary_body_part:
                  form.auxiliary_body_part === main_body_part ? null : form.auxiliary_body_part,
              })
            }
            optionLabel={(option) => t(bodyAreaNameKey(option))}
            emptyLabel={t("exerciseLibrary.creator.fields.none")}

            disabled={saving}
          />
        </label>

        <label className="form-label">
          <span className="form-label-text">
            {t("exerciseLibrary.creator.fields.auxiliaryBodyPart")}
          </span>
          <ChoiceControl
            options={BODY_AREAS.filter((area) => area !== form.main_body_part)}
            value={form.auxiliary_body_part ?? null}
            onChange={(auxiliary_body_part) => set({ auxiliary_body_part })}
            optionLabel={(option) => t(bodyAreaNameKey(option))}
            emptyLabel={t("exerciseLibrary.creator.fields.none")}

            disabled={saving}
          />
        </label>

        <div className="form-label">
          <span className="form-label-text">{t("exerciseLibrary.creator.fields.equipment")}</span>
          <ChoicesControl
            options={EQUIPMENT}
            value={form.equipment}
            onChange={(equipment) => set({ equipment })}
            optionLabel={(option) => t(equipmentNameKey(option))}
            addLabel={t("exerciseLibrary.creator.fields.addEquipment")}
            removeLabel={(option) =>
              t("exerciseLibrary.creator.fields.removeEquipment", {
                name: t(equipmentNameKey(option)),
              })
            }
            disabled={saving}
          />
        </div>

        <label className="form-label">
          <span className="form-label-text">{t("exerciseLibrary.creator.fields.description")}</span>
          <TextareaControl
            value={form.description_en}
            onChange={(event) => set({ description_en: event.target.value })}
            rows={4}
            disabled={saving}
          />
        </label>

        <Checkbox
          checked={form.is_public}
          onChange={(e) => set({ is_public: e.target.checked })}
          label={t("exerciseLibrary.creator.fields.public")}
          disabled={saving}
        />
      </form>
    </Modal>
  );
};

export default ExerciseCreator;
