import type React from "react";
import { InputControl } from "@fitvibe/ui";
import { useTranslation } from "react-i18next";
import { TRAINING_DATA_CONFIG } from "../../config/trainingSurfaces";

export interface CaloriesFieldProps {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}

/**
 * The energy an athlete used in a workout they did (ADR-086); always optional. Exercises
 * and plans have none, because it depends on the person.
 */
export const CaloriesField: React.FC<CaloriesFieldProps> = ({ value, onChange, disabled }) => {
  const { t } = useTranslation();
  return (
    <label className="form-label">
      <span className="form-label-text">{t("workoutResult.calories.label")}</span>
      <InputControl
        type="number"
        inputMode="numeric"
        min={1}
        max={TRAINING_DATA_CONFIG.caloriesMaxKcal}
        step={1}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
};
