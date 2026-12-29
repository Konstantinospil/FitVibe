/**
 * What a person types as the second factor: six digits from an authenticator app, or a
 * backup code (XXXX-XXXX, without the look-alikes I, O, 0 and 1). The server checks the
 * same format in apps/backend/src/modules/auth/auth.schemas.ts.
 */
const SECOND_FACTOR_CODE = /^(?:\d{6}|[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4})$/;

/** Length of a backup code, the longest value. */
export const SECOND_FACTOR_CODE_MAX_LENGTH = 9;

/** The typed text without characters that no code contains. */
export function toSecondFactorCode(typed: string): string {
  return typed
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, "")
    .slice(0, SECOND_FACTOR_CODE_MAX_LENGTH);
}

export function isSecondFactorCode(code: string): boolean {
  return SECOND_FACTOR_CODE.test(code);
}
