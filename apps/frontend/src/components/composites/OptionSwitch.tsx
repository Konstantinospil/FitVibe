import { Button } from "@fitvibe/ui";

export interface OptionSwitchProps<T extends string | number> {
  options: readonly T[];
  value: T;
  onChange: (value: T) => void;
  /** Accessible name of the group, e.g. "Calendar view". */
  label: string;
  /** Visible label per option. */
  optionLabel: (option: T) => string;
}

/**
 * Toggle-button group for picking one of a few options. The chosen option is
 * the pressed button (`aria-pressed`), so the state doesn't rely on colour.
 */
function OptionSwitch<T extends string | number>({
  options,
  value,
  onChange,
  label,
  optionLabel,
}: OptionSwitchProps<T>) {
  return (
    <div className="option-switch" role="group" aria-label={label}>
      {options.map((option) => (
        <Button
          key={option}
          type="button"
          size="sm"
          variant={option === value ? "primary" : "secondary"}
          aria-pressed={option === value}
          onClick={() => onChange(option)}
        >
          {optionLabel(option)}
        </Button>
      ))}
    </div>
  );
}

export default OptionSwitch;
