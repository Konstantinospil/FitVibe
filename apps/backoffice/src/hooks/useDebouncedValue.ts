import { useEffect, useState } from "react";
import { BACKOFFICE_LIST_CONFIG } from "../config/lists";

/**
 * Returns `value` once it has stopped changing for `delayMs`, so a text filter
 * queries the server once per pause instead of once per keystroke.
 */
export function useDebouncedValue<T>(
  value: T,
  delayMs: number = BACKOFFICE_LIST_CONFIG.filterDebounceMs,
): T {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const handle = window.setTimeout(() => setDebounced(value), delayMs);
    return () => window.clearTimeout(handle);
  }, [value, delayMs]);

  return debounced;
}
