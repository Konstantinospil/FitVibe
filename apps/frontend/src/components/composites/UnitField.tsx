import type React from "react";
import { useId } from "react";
import { InputControl } from "@fitvibe/ui";
import { joinPair, splitPair } from "../../lib/units/pair";

export interface UnitFieldProps {
  label: string;
  /** One unit, or two for stones and pounds or feet and inches. */
  units: readonly string[];
  /** The field's text; with two units, both halves as `joinPair` writes them. */
  value: string;
  onChange: (value: string) => void;
  invalid?: boolean;
  describedBy?: string;
  required?: boolean;
  disabled?: boolean;
}

/** A number in the athlete's unit; stones and feet come with a second field (ADR-084). */
export const UnitField: React.FC<UnitFieldProps> = ({
  label,
  units,
  value,
  onChange,
  invalid = false,
  describedBy,
  required = false,
  disabled = false,
}) => {
  const id = useId();
  const [bigUnit, smallUnit] = units;
  const input = (
    text: string,
    change: (text: string) => void,
    options: { unitId?: string; required?: boolean } = {},
  ) => (
    <InputControl
      type="number"
      inputMode="decimal"
      min={0}
      step="any"
      value={text}
      required={options.required}
      disabled={disabled}
      variant={invalid ? "error" : "default"}
      aria-invalid={invalid ? "true" : undefined}
      aria-describedby={describedBy}
      aria-labelledby={options.unitId ? `${id} ${options.unitId}` : id}
      onChange={(event) => change(event.target.value)}
    />
  );
  if (!smallUnit) {
    return (
      <label className="form-label">
        <span id={id} className="form-label-text">
          {label}
        </span>
        {input(value, onChange, { required })}
      </label>
    );
  }
  const { whole, rest } = splitPair(value);
  // An empty second half counts as zero, so only the first is required.
  return (
    <div className="form-label">
      <span id={id} className="form-label-text">
        {label}
      </span>
      <div className="paired-units-field">
        {input(whole, (next) => onChange(joinPair(next, rest)), { unitId: `${id}-big`, required })}
        <span id={`${id}-big`}>{bigUnit}</span>
        {input(rest, (next) => onChange(joinPair(whole, next)), { unitId: `${id}-small` })}
        <span id={`${id}-small`}>{smallUnit}</span>
      </div>
    </div>
  );
};
