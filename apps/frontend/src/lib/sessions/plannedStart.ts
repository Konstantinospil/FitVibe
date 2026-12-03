/**
 * Reads a `datetime-local` input value (local time, no zone) as the ISO
 * date-time the API expects, or null while it is empty or not a valid date.
 * Used wherever a workout is copied to a chosen start time.
 */
export function plannedStartFromInput(value: string): string | null {
  if (value === "") {
    return null;
  }
  const parsed = new Date(value);
  return Number.isFinite(parsed.getTime()) ? parsed.toISOString() : null;
}
