/**
 * Account bounds the server enforces (AUTH_SECURITY_POLICY in
 * apps/backend/src/config/security-policy.ts). Checked here first so a wrong
 * value is explained before it is sent; a contract test keeps both in step.
 */
export const ACCOUNT_LIMITS = {
  passwordMinLength: 12,
  passwordMaxLength: 128,
  usernameMinLength: 3,
  usernameMaxLength: 50,
  /** The alias edited in Settings (US-1.1); longer names from registration stay as they are. */
  aliasMinLength: 3,
  aliasMaxLength: 32,
  aliasChangeIntervalDays: 30,
  displayNameMaxLength: 120,
  bioMaxLength: 500,
  minAgeYears: 13,
  maxAgeYears: 120,
  /** Age from which adult-only features open (FR-017, ADR-054 §8). */
  adultAgeYears: 18,
} as const;
