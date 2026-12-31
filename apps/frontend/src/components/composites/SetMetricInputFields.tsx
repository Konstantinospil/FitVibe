import type React from "react";
import { InputControl } from "@fitvibe/ui";
import { useTranslation } from "react-i18next";
import {
  labelKeyFor,
  SET_METRIC_FIELDS,
  type SetMetric,
  type SetMetricField,
  type SetMetricInputs,
} from "../../lib/forms/setMetrics";
import type { DistanceUnit } from "../../lib/units/distance";
import type { SetUnits } from "../../lib/units/useSetUnits";
import { DistanceField } from "./DistanceField";

export interface SetMetricInputFieldsProps {
  inputs: SetMetricInputs;
  onChange: (metric: SetMetric, value: string) => void;
  units: SetUnits;
  onDistanceUnitChange: (unit: DistanceUnit) => void;
  /** False while the units load: load and distance wait, so none is read in the other one. */
  loadUnitReady?: boolean;
  fields?: readonly SetMetricField[];
  disabled?: boolean;
}

/**
 * The input fields of one set, the same in the manual Log, the live workout and a
 * correction. The form around them brings the `set-fields` layout.
 */
export const SetMetricInputFields: React.FC<SetMetricInputFieldsProps> = ({
  inputs,
  onChange,
  units,
  onDistanceUnitChange,
  loadUnitReady = true,
  fields = SET_METRIC_FIELDS,
  disabled = false,
}) => {
  const { t } = useTranslation();
  return (
    <>
      {fields.map((field) =>
        field.metric === "distance_m" ? (
          <DistanceField
            key={field.metric}
            value={inputs.distance_m}
            unit={units.distance}
            disabled={disabled || !loadUnitReady}
            onChange={(value) => onChange("distance_m", value)}
            onUnitChange={onDistanceUnitChange}
          />
        ) : (
          <label key={field.metric} className="form-label">
            <span className="form-label-text">{t(labelKeyFor(field, units))}</span>
            <InputControl
              type="number"
              inputMode={field.integer ? "numeric" : "decimal"}
              min={field.min}
              max={field.max}
              step={field.integer ? 1 : "any"}
              value={inputs[field.metric]}
              disabled={disabled || (field.metric === "weight_kg" && !loadUnitReady)}
              onChange={(event) => onChange(field.metric, event.target.value)}
            />
          </label>
        ),
      )}
    </>
  );
};
