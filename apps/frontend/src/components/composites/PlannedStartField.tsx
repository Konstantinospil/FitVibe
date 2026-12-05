import type React from "react";
import { InputControl } from "@fitvibe/ui";

export interface PlannedStartFieldProps {
  /** Visible label, such as "Start" or "New date". */
  label: string;
  /** The raw `datetime-local` value; read it with `plannedStartFromInput`. */
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}

/**
 * The start-time field of every form that puts a workout into the plan
 * (ADR-055): copying a shared workout, planning a Library workout and reusing a
 * session. The form around it keeps its own description, buttons and errors.
 */
export const PlannedStartField: React.FC<PlannedStartFieldProps> = ({
  label,
  value,
  onChange,
  disabled,
}) => (
  <label className="form-label">
    <span className="form-label-text">{label}</span>
    <InputControl
      type="datetime-local"
      value={value}
      disabled={disabled}
      onChange={(event) => onChange(event.target.value)}
    />
  </label>
);
