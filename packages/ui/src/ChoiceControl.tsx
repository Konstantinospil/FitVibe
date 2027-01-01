import { SelectControl, type SelectControlProps } from "./FieldControls";

export interface ChoiceControlProps<T extends string> extends Omit<
  SelectControlProps,
  "value" | "onChange" | "children"
> {
  options: readonly T[];
  value: T | null;
  onChange: (value: T | null) => void;
  optionLabel: (option: T) => string;
  /** The entry for no value, such as "All types". */
  emptyLabel: string;
}

/** One value from a fixed list, or none. */
export function ChoiceControl<T extends string>({
  options,
  value,
  onChange,
  optionLabel,
  emptyLabel,
  ...props
}: ChoiceControlProps<T>) {
  return (
    <SelectControl
      {...props}
      value={value ?? ""}
      onChange={(event) =>
        onChange(options.find((option) => option === event.target.value) ?? null)
      }
    >
      <option value="">{emptyLabel}</option>
      {options.map((option) => (
        <option key={option} value={option}>
          {optionLabel(option)}
        </option>
      ))}
    </SelectControl>
  );
}
