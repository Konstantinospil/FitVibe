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
import type { LoadUnit } from "../../lib/units/load";

export interface SetMetricInputFieldsProps {
  inputs: SetMetricInputs;
  onChange: (metric: SetMetric, value: string) => void;
  loadUnit: LoadUnit;
  /** False while the unit loads: load waits for it, so it is never read in the other one. */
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
  loadUnit,
  loadUnitReady = true,
  fields = SET_METRIC_FIELDS,
  disabled = false,
}) => {
  const { t } = useTranslation();
  return (
    <>
      {fields.map((field) => (
        <label key={field.metric} className="form-label">
          <span className="form-label-text">{t(labelKeyFor(field, loadUnit))}</span>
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
      ))}
    </>
  );
};
