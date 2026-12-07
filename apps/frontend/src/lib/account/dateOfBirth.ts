import { ACCOUNT_LIMITS } from "../../config/account";

const ISO_DATE_LENGTH = "YYYY-MM-DD".length;
const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** Today's UTC date minus `years` years, as `YYYY-MM-DD`. */
export function dateYearsAgo(years: number, today: Date = new Date()): string {
  return new Date(Date.UTC(today.getUTCFullYear() - years, today.getUTCMonth(), today.getUTCDate()))
    .toISOString()
    .slice(0, ISO_DATE_LENGTH);
}

/**
 * The dates of birth the server accepts today: an age within
 * `ACCOUNT_LIMITS.minAgeYears`–`maxAgeYears` (the same rule as registration and
 * the set-once route, `dateOfBirthSchema` on the server).
 */
export function dateOfBirthBounds(today: Date = new Date()): { min: string; max: string } {
  return {
    min: dateYearsAgo(ACCOUNT_LIMITS.maxAgeYears, today),
    max: dateYearsAgo(ACCOUNT_LIMITS.minAgeYears, today),
  };
}

/** Whether `value` is a `YYYY-MM-DD` date within {@link dateOfBirthBounds}. */
export function isDateOfBirthInRange(value: string, today: Date = new Date()): boolean {
  if (!ISO_DATE_PATTERN.test(value)) {
    return false;
  }
  const { min, max } = dateOfBirthBounds(today);
  return value >= min && value <= max;
}
