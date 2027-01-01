import { Button } from "./Button";
import { SelectControl } from "./FieldControls";

export interface ChoicesControlProps<T extends string> {
  /** Every value, in the order the chosen ones are kept in. */
  options: readonly T[];
  value: readonly T[];
  onChange: (value: T[]) => void;
  optionLabel: (option: T) => string;
  /** Names the list and is its empty entry, such as "Add equipment". */
  addLabel: string;
  removeLabel: (option: T) => string;
  disabled?: boolean;
}

/** Several values from a fixed list: choose one to add it, press a chosen one to remove it. */
export function ChoicesControl<T extends string>({
  options,
  value,
  onChange,
  optionLabel,
  addLabel,
  removeLabel,
  disabled = false,
}: ChoicesControlProps<T>) {
  const chosen = options.filter((option) => value.includes(option));
  const open = options
    .filter((option) => !value.includes(option))
    .map((option) => ({ option, label: optionLabel(option) }))
    .sort((a, b) => a.label.localeCompare(b.label));
  return (
    <div data-component="choices-list">
      <SelectControl
        aria-label={addLabel}
        value=""
        disabled={disabled}
        onChange={(event) => {
          const added = event.target.value;
          onChange(options.filter((option) => option === added || value.includes(option)));
        }}
      >
        <option value="">{addLabel}</option>
        {open.map(({ option, label }) => (
          <option key={option} value={option}>
            {label}
          </option>
        ))}
      </SelectControl>
      {chosen.length > 0 ? (
        <div role="list">
          {chosen.map((option) => (
            <div key={option} role="listitem">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                aria-label={removeLabel(option)}
                disabled={disabled}
                onClick={() => onChange(chosen.filter((other) => other !== option))}
              >
                {optionLabel(option)} <span aria-hidden="true">×</span>
              </Button>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
