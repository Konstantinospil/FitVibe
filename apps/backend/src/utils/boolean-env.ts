const TRUE_VALUES = new Set(["true", "1", "yes", "y", "on"]);

/** Reads a switch from the environment; an unset one has the fallback. */
export function parseBoolean(value: string | undefined, fallback: boolean): boolean {
  return value === undefined ? fallback : TRUE_VALUES.has(value.trim().toLowerCase());
}
