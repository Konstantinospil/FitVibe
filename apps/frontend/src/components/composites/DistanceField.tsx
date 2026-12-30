import type React from "react";
import { useId } from "react";
import { InputControl, SelectControl } from "@fitvibe/ui";
import { useTranslation } from "react-i18next";
import { fieldFor } from "../../lib/forms/setMetrics";
import { DISTANCE_UNITS, type DistanceUnit } from "../../lib/units/distance";

export interface DistanceFieldProps {
  value: string;
  unit: DistanceUnit;
  onChange: (value: string) => void;
  onUnitChange: (unit: DistanceUnit) => void;
  disabled?: boolean;
}

/** A distance and its unit, which the athlete can change per exercise (ADR-083). */
export const DistanceField: React.FC<DistanceFieldProps> = ({
  value,
  unit,
  onChange,
  onUnitChange,
  disabled = false,
}) => {
  const { t } = useTranslation();
  const inputId = useId();
  // Not at import time: in the bundled app this module can load before setMetrics.
  const field = fieldFor("distance_m");
  return (
    <div className="form-label distance-field">
      <label className="form-label-text" htmlFor={inputId}>
        {t(field.labelKey)}
      </label>
      <div className="distance-field__controls">
        <InputControl
          id={inputId}
          type="number"
          inputMode="decimal"
          min={field.min}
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
              {option}
            </option>
          ))}
        </SelectControl>
      </div>
    </div>
  );
};
