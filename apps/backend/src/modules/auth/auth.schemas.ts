import { z } from "zod";
import { AUTH_SECURITY_POLICY } from "../../config/security-policy.js";
import { getParameter } from "../parameters/parameters.runtime.js";
import { BODY_WEIGHT_UNITS } from "../users/users.types.js";

const { account, linkToken, password } = AUTH_SECURITY_POLICY;

// Structural validation only. The role-aware shared policy and online breach
// screening execute server-side before credential persistence.
export const passwordPolicy = z
  .string()
  .min(password.minLengthFloor, "passwordMinLength")
  .max(password.maxLength);

/**
 * A name as registration, Settings and the administration accept it (ADR-079).
 * Longer names from before stay valid until their owner changes them.
 */
export const usernameSchema = z
  .string()
  .min(account.aliasMinLength)
  .max(account.aliasMaxLength)
  .regex(/^[a-zA-Z0-9_.-]+$/, "usernameFormat");

/** Whether a date of birth gives an age within the minimum age–`maxAgeYears` today (UTC). */
function isDateOfBirthInRange(dateOfBirth: string): boolean {
  const birthDate = new Date(`${dateOfBirth}T00:00:00.000Z`);
  const today = new Date();
  const minimumBirthDate = new Date(
    Date.UTC(
      today.getUTCFullYear() - getParameter("min_account_age_years", today),
      today.getUTCMonth(),
      today.getUTCDate(),
    ),
  );
  const maximumBirthDate = new Date(
    Date.UTC(today.getUTCFullYear() - account.maxAgeYears, today.getUTCMonth(), today.getUTCDate()),
  );
  return birthDate <= minimumBirthDate && birthDate >= maximumBirthDate;
}

/**
 * A date of birth as registration accepts it: an ISO date (`YYYY-MM-DD`) that
 * gives an age within the account limits, so never in the future. Shared by
 * registration and the set-once route (US-24.1).
 */
export const dateOfBirthSchema = z
  .string()
  .date()
  .refine(isDateOfBirthInRange, { message: "DATE_OF_BIRTH_OUT_OF_RANGE" });

const registerProfileSchema = z
  .object({
    display_name: z.string().min(1).max(100).optional(),
    sex: z.string().trim().min(1).max(100).optional(),
    measurement_system: z.enum(["metric", "imperial"]).optional(),
    body_weight_unit: z.enum(BODY_WEIGHT_UNITS).optional(),
    weight_kg: z.number().finite().optional(),
    height_cm: z.number().finite().optional(),
    fitness_level: z.string().trim().min(1).max(100).optional(),
    date_of_birth: dateOfBirthSchema.optional(),
    /** @deprecated Send date_of_birth instead. */
    age: z
      .number()
      .int()
      .max(account.maxAgeYears)
      .refine((age) => age >= getParameter("min_account_age_years"), "AGE_BELOW_MINIMUM")
      .optional(),
  })
  .refine((profile) => !(profile.date_of_birth && profile.age !== undefined), {
    message: "DATE_OF_BIRTH_AGE_CONFLICT",
    path: ["date_of_birth"],
  });

// One-time link token: linkToken.randomBytes random bytes, base64url.
const registrationTokenSchema = z
  .string()
  .min(linkToken.minLength)
  .max(linkToken.maxLength)
  .regex(/^[A-Za-z0-9_-]+$/, "AUTH_INVALID_TOKEN");

/** Step 1 of email-first registration (ADR-039): the address only. */
export const StartRegistrationSchema = z.object({
  email: z.string().trim().email().max(account.emailMaxLength),
  locale: z
    .string()
    .regex(/^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})?$/)
    .optional(),
});

export const RegistrationIntentSchema = z.object({
  token: registrationTokenSchema,
});

/** Step 2: everything else, for the holder of the emailed link. */
export const CompleteRegistrationSchema = z
  .object({
    token: registrationTokenSchema,
    alias: usernameSchema.optional(),
    username: usernameSchema.optional(),
    password: passwordPolicy,
    profile: registerProfileSchema.optional(),
    terms_accepted: z.boolean(),
  })
  .refine((data) => Boolean((data.alias ?? data.username)?.trim()), {
    message: "ALIAS_REQUIRED",
    path: ["alias"],
  })
  .refine((data) => data.terms_accepted === true, {
    message: "TERMS_ACCEPTANCE_REQUIRED",
    path: ["terms_accepted"],
  });

export const LoginSchema = z.object({
  // Field name stays "email" for API compatibility, but login accepts either
  // the primary email address or the profile alias (for example "admin").
  email: z.string().trim().min(1).max(account.emailMaxLength),
  password: z.string().min(1),
});

export const ForgotPasswordSchema = z.object({
  email: z.string().email(),
});

export const ResetPasswordSchema = z.object({
  token: z.string().min(1),
  newPassword: passwordPolicy,
});

export const RevokeSessionsSchema = z
  .object({
    sessionId: z.string().uuid().optional(),
    revokeAll: z.boolean().optional(),
    revokeOthers: z.boolean().optional(),
  })
  .refine((data) => Boolean(data.sessionId || data.revokeAll || data.revokeOthers), {
    message: "sessionIdRequired",
    path: ["sessionId"],
  })
  .refine((data) => !(data.revokeAll && data.revokeOthers), {
    message: "revokeConflict",
    path: ["revokeAll"],
  });

const TWO_FACTOR_CODE_REGEX = /^(?:\d{6}|[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4})$/i;

export const Verify2FALoginSchema = z.object({
  pendingSessionId: z.string().uuid(),
  code: z
    .string()
    .trim()
    .regex(TWO_FACTOR_CODE_REGEX, "Code must be a 6-digit TOTP or XXXX-XXXX backup code"),
});

export const AcceptTermsSchema = z
  .object({
    terms_accepted: z.boolean(),
  })
  .refine((data) => data.terms_accepted === true, {
    message: "TERMS_ACCEPTANCE_REQUIRED",
    path: ["terms_accepted"],
  });

export const AcceptPrivacyPolicySchema = z
  .object({
    privacy_policy_accepted: z.boolean(),
  })
  .refine((data) => data.privacy_policy_accepted === true, {
    message: "PRIVACY_ACCEPTANCE_REQUIRED",
    path: ["privacy_policy_accepted"],
  });

export const ResendVerificationSchema = z.object({
  email: z.string().email(),
});
