import type React from "react";
import { useId } from "react";
import { InputControl, SelectControl } from "@fitvibe/ui";
import { useTranslation } from "react-i18next";
import { DISTANCE_LABEL_KEYS, fieldFor } from "../../lib/forms/setMetrics";
import { DISTANCE_UNITS, type DistanceUnit } from "../../lib/units/distance";

export interface DistanceFieldProps {
  value: string;
  unit: DistanceUnit;
  onChange: (value: string) => void;
  onUnitChange: (unit: DistanceUnit) => void;
  disabled?: boolean;
}

/** A distance and its unit, which the athlete can change per exercise (ADR-081). */
export const DistanceField: React.FC<DistanceFieldProps> = ({
  value,
  unit,
  onChange,
  onUnitChange,
  disabled = false,
}) => {
  const { t } = useTranslation();
  const inputId = useId();
  return (
    <div className="form-label distance-field">
      <label className="form-label-text" htmlFor={inputId}>
        {t(DISTANCE_LABEL_KEYS[unit])}
      </label>
      <div className="distance-field__controls">
        <InputControl
          id={inputId}
          type="number"
          inputMode="decimal"
          min={fieldFor("distance_m").min}
          step="any"
          value={value}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value)}
        />
        <SelectControl
          aria-label={t("logSurface.fields.distanceUnit")}
          value={unit}
          disabled={disabled}
          onChange={(event) => {
            const chosen = DISTANCE_UNITS.find((option) => option === event.target.value);
            if (chosen) {
              onUnitChange(chosen);
            }
          }}
        >
          {DISTANCE_UNITS.map((option) => (
            <option key={option} value={option}>
              {t(`distanceUnits.${option}`)}
            </option>
          ))}
        </SelectControl>
      </div>
    </div>
  );
};
