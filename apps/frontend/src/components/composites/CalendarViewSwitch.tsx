import type React from "react";
import OptionSwitch from "./OptionSwitch";

export type CalendarView = "month" | "week" | "day";

export const CALENDAR_VIEWS: readonly CalendarView[] = ["month", "week", "day"];

export interface CalendarViewSwitchProps {
  view: CalendarView;
  onChange: (view: CalendarView) => void;
  /** Accessible name of the group, e.g. "Calendar view". */
  label: string;
  /** Visible label per view. */
  viewLabel: (view: CalendarView) => string;
}

/** Switches between the month, week and day views (an OptionSwitch). */
const CalendarViewSwitch: React.FC<CalendarViewSwitchProps> = ({
  view,
  onChange,
  label,
  viewLabel,
}) => (
  <OptionSwitch
    options={CALENDAR_VIEWS}
    value={view}
    onChange={onChange}
    label={label}
    optionLabel={viewLabel}
  />
);

export default CalendarViewSwitch;
