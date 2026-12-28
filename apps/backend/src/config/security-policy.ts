/**
 * Code-owned authentication security policy.
 *
 * These values are not administrator-tunable application settings. They are
 * security invariants or code-reviewed security parameters. Governed settings
 * may strengthen a floor (for example password length) but cannot weaken it.
 */
export const AUTH_SECURITY_POLICY = {
  password: {
    minLengthFloor: 12,
    privilegedMinLengthFloor: 16,
    maxLength: 128,
    hashCost: 12,
  },
  account: {
    usernameMinLength: 3,
    usernameMaxLength: 50,
    /** The alias edited in Settings (US-1.1-AC01). */
    aliasMinLength: 3,
    aliasMaxLength: 32,
    aliasChangeIntervalDays: 30,
    displayNameMaxLength: 120,
    bioMaxLength: 500,
    // RFC 5321 limit for a forward path, the longest address a mail server accepts.
    emailMaxLength: 254,
    minAgeYears: 13,
    maxAgeYears: 120,
    // Adult-only features (FR-017, ADR-054 §8): sharing beyond private, share
    // links, public workouts and comments. Computed per request, never stored.
    adultAgeYears: 18,
    // Youngest age for consent to daily tracking (ADR-068), set by the owner. Under
    // Article 8 GDPR a parent may have to consent below 16; see the ADR's legal risk.
    trackingConsentAgeYears: 13,
  },
  // One-time links (verification, reset, registration, contact): random bytes
  // encoded as base64url, and the length range a submitted token may have.
  linkToken: {
    randomBytes: 32,
    minLength: 20,
    maxLength: 128,
  },
  // ADR-078: lets a person whose sign-in was refused accept the new terms.
  termsAcceptance: {
    cookieName: "fitvibe_terms",
    ttlMinutes: 15,
  },
  timing: {
    minOperationMs: 300,
    jitterMs: 10,
    maxVariancePercent: 10,
  },
  totp: {
    stepSeconds: 30,
    windowSteps: 1,
    digits: 6,
  },
  passwordReset: {
    // Accepted PASSWORD_AND_AUTHENTICATION_POLICY.md §4: code-owned ceiling.
    maxTtlMinutes: 15,
  },
  backupCodes: {
    count: 10,
    length: 8,
    hashCost: 10,
    alphabet: "ABCDEFGHJKLMNPQRSTUVWXYZ23456789",
  },
  contactVerification: {
    resendLimit: 3,
    resendWindowMinutes: 60,
    tokenRetentionDays: 7,
  },
} as const;
