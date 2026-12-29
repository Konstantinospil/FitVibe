/**
 * Account bounds the server enforces (AUTH_SECURITY_POLICY in
 * apps/backend/src/config/security-policy.ts). Checked here first so a wrong
 * value is explained before it is sent; a contract test keeps both in step.
 */
export const ACCOUNT_LIMITS = {
  passwordMinLength: 12,
  passwordMaxLength: 128,
  /** At registration and in Settings. Longer names from before ADR-079 stay as they are. */
  aliasMinLength: 3,
  aliasMaxLength: 32,
  aliasChangeIntervalDays: 30,
  displayNameMaxLength: 120,
  bioMaxLength: 500,
  maxAgeYears: 120,
} as const;
