import type React from "react";
import { useId } from "react";
import { InputControl } from "@fitvibe/ui";
import { joinStones, splitStones, type BodyWeightUnit } from "../../lib/units/bodyWeight";

export interface BodyWeightFieldProps {
  label: string;
  unit: BodyWeightUnit;
  /** The field's text in `unit`; see `bodyWeightText`. */
  value: string;
  onChange: (value: string) => void;
  invalid?: boolean;
  describedBy?: string;
}

/** A body weight in the athlete's unit; stones come with a second field for pounds (ADR-084). */
export const BodyWeightField: React.FC<BodyWeightFieldProps> = ({
  label,
  unit,
  value,
  onChange,
  invalid = false,
  describedBy,
}) => {
  const id = useId();
  const input = (text: string, change: (text: string) => void, unitId?: string) => (
    <InputControl
      type="number"
      inputMode="decimal"
      min={0}
      step="any"
      value={text}
      variant={invalid ? "error" : "default"}
      aria-invalid={invalid ? "true" : undefined}
      aria-describedby={describedBy}
      aria-labelledby={unitId ? `${id} ${unitId}` : id}
      onChange={(event) => change(event.target.value)}
    />
  );
  if (unit !== "st") {
    return (
      <label className="form-label">
        <span id={id} className="form-label-text">
          {label}
        </span>
        {input(value, onChange)}
      </label>
    );
  }
  const { stones, pounds } = splitStones(value);
  return (
    <div className="form-label">
      <span id={id} className="form-label-text">
        {label}
      </span>
      <div className="stones-field">
        {input(stones, (next) => onChange(joinStones(next, pounds)), `${id}-st`)}
        <span id={`${id}-st`}>st</span>
        {input(pounds, (next) => onChange(joinStones(stones, next)), `${id}-lb`)}
        <span id={`${id}-lb`}>lb</span>
      </div>
    </div>
  );
};
