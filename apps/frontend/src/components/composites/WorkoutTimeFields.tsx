import type React from "react";
import { InputControl } from "@fitvibe/ui";
import { useTranslation } from "react-i18next";
import { localDateKey, SESSION_DURATION_LIMITS } from "../../lib/scheduling/sessionSchedule";
import type { WorkoutTimeInputs } from "../../lib/sessions/workoutTime";

export interface WorkoutTimeFieldsProps {
  value: WorkoutTimeInputs;
  onChange: (value: WorkoutTimeInputs) => void;
  disabled?: boolean;
}

/** Day, start time and length of a workout that was done; read them with `readWorkoutTime`. */
export const WorkoutTimeFields: React.FC<WorkoutTimeFieldsProps> = ({
  value,
  onChange,
  disabled,
}) => {
  const { t } = useTranslation();
  return (
    <div className="log-surface__when">
      <label className="form-label">
        <span className="form-label-text">{t("calendarSurface.schedule.fields.day")}</span>
        <InputControl
          type="date"
          value={value.day}
          max={localDateKey(new Date())}
          required
          disabled={disabled}
          onChange={(event) => onChange({ ...value, day: event.target.value })}
        />
      </label>
      <label className="form-label">
        <span className="form-label-text">{t("logSurface.fields.startTime")}</span>
        <InputControl
          type="time"
          value={value.time}
          required
          disabled={disabled}
          onChange={(event) => onChange({ ...value, time: event.target.value })}
        />
      </label>
      <label className="form-label">
        <span className="form-label-text">{t("calendarSurface.schedule.fields.duration")}</span>
        <InputControl
          type="number"
          inputMode="numeric"
          min={SESSION_DURATION_LIMITS.min}
          max={SESSION_DURATION_LIMITS.max}
          step={1}
          value={value.length}
          required
          disabled={disabled}
          onChange={(event) => onChange({ ...value, length: event.target.value })}
        />
      </label>
    </div>
  );
};
