import { z } from "zod";

/**
 * Values with a legal effect that a legal officer changes in the Backoffice (ADR-080).
 *
 * `defaultValue` applies until the first change. `min` and `max` are guard rails against
 * typing errors and against values no law allows; the value itself is never in the code
 * that uses it. `token` is the name under which a legal text can quote the value.
 */
export type ParameterGroup = "age" | "retention" | "operator";

interface NumberDefinition {
  kind: "years" | "days" | "minutes";
  group: ParameterGroup;
  token: string;
  min: number;
  max: number;
  defaultValue: number;
}
interface TextDefinition {
  kind: "email" | "text";
  group: ParameterGroup;
  token: string;
  maxLength: number;
  defaultValue: string;
}
export type ParameterDefinition = NumberDefinition | TextDefinition;

const EMAIL_MAX_LENGTH = 254;
const OPERATOR_NAME_MAX_LENGTH = 200;
const CONTACT_ADDRESS = "kpilpilidis@gmail.com";

export const PARAMETER_REGISTRY = {
  // Article 8 GDPR lets no country go below 13; 18 is the age of majority in the EU.
  min_account_age_years: {
    kind: "years",
    group: "age",
    token: "minAgeYears",
    min: 13,
    max: 18,
    defaultValue: 13,
  },
  tracking_consent_age_years: {
    kind: "years",
    group: "age",
    token: "trackingConsentAgeYears",
    min: 13,
    max: 18,
    defaultValue: 13,
  },
  // Adult-only features (FR-017): the age may rise, but never open them to minors.
  adult_age_years: {
    kind: "years",
    group: "age",
    token: "adultAgeYears",
    min: 18,
    max: 21,
    defaultValue: 18,
  },
  // At most 30 days: Article 12 GDPR gives one month to answer a request.
  account_deletion_delay_minutes: {
    kind: "minutes",
    group: "retention",
    token: "accountDeletionDelay",
    min: 0,
    max: 43_200,
    defaultValue: 15,
  },
  backup_erasure_days: {
    kind: "days",
    group: "retention",
    token: "backupErasurePeriod",
    min: 1,
    max: 365,
    defaultValue: 14,
  },
  unverified_account_days: {
    kind: "days",
    group: "retention",
    token: "unverifiedAccountPeriod",
    min: 1,
    max: 90,
    defaultValue: 7,
  },
  ended_session_days: {
    kind: "days",
    group: "retention",
    token: "endedSessionPeriod",
    min: 1,
    max: 365,
    defaultValue: 30,
  },
  operator_name: {
    kind: "text",
    group: "operator",
    token: "operatorName",
    maxLength: OPERATOR_NAME_MAX_LENGTH,
    defaultValue: "FitVibe",
  },
  privacy_email: {
    kind: "email",
    group: "operator",
    token: "privacyEmail",
    maxLength: EMAIL_MAX_LENGTH,
    defaultValue: CONTACT_ADDRESS,
  },
  data_protection_officer_email: {
    kind: "email",
    group: "operator",
    token: "dataProtectionOfficerEmail",
    maxLength: EMAIL_MAX_LENGTH,
    defaultValue: CONTACT_ADDRESS,
  },
  legal_email: {
    kind: "email",
    group: "operator",
    token: "legalEmail",
    maxLength: EMAIL_MAX_LENGTH,
    defaultValue: CONTACT_ADDRESS,
  },
} as const satisfies Record<string, ParameterDefinition>;

export type ParameterKey = keyof typeof PARAMETER_REGISTRY;
export type ParameterValue<K extends ParameterKey = ParameterKey> =
  (typeof PARAMETER_REGISTRY)[K]["kind"] extends "email" | "text" ? string : number;
export type ParameterValues = { [K in ParameterKey]: ParameterValue<K> };

export const PARAMETER_KEYS = Object.keys(PARAMETER_REGISTRY) as ParameterKey[];

export function isParameterKey(key: string): key is ParameterKey {
  return Object.hasOwn(PARAMETER_REGISTRY, key);
}

export function parameterSchema(key: ParameterKey): z.ZodType<string | number> {
  const definition: ParameterDefinition = PARAMETER_REGISTRY[key];
  switch (definition.kind) {
    case "email":
      return z.string().trim().email().max(definition.maxLength);
    case "text":
      return z.string().trim().min(1).max(definition.maxLength);
    default:
      return z.number().int().min(definition.min).max(definition.max);
  }
}

/** A pair whose first value may not be greater than the second. */
export const PARAMETER_ORDER = [
  ["min_account_age_years", "tracking_consent_age_years"],
  ["tracking_consent_age_years", "adult_age_years"],
] as const satisfies ReadonlyArray<readonly [ParameterKey, ParameterKey]>;

export function defaultParameterValues(): ParameterValues {
  return Object.fromEntries(
    PARAMETER_KEYS.map((key) => [key, PARAMETER_REGISTRY[key].defaultValue]),
  ) as ParameterValues;
}
