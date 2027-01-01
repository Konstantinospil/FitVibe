import type { UpdateProfileRequest, UserProfile } from "../../services/accountApi";
import { ACCOUNT_LIMITS } from "../../config/account";
import {
  bodyWeightKg,
  bodyWeightText,
  formatBodyWeight,
  type BodyWeightUnit,
} from "../units/bodyWeight";
import { BODY_WEIGHT_KG_LIMITS } from "../units/load";

/** The profile fields as typed in Settings (FR-009). */
export interface ProfileForm {
  displayName: string;
  alias: string;
  bio: string;
  /** In the athlete's unit; see `bodyWeightText`. */
  weight: string;
  fitnessLevel: string;
  trainingFrequency: string;
}

/** Why a profile can't be saved: a text key and the values it names. */
export interface ProfileProblem {
  messageKey: string;
  values?: Record<string, string | number>;
}

const ALIAS_PATTERN = /^[a-zA-Z0-9_.-]+$/;

export function profileForm(profile: UserProfile, unit: BodyWeightUnit): ProfileForm {
  return {
    displayName: profile.displayName ?? "",
    alias: profile.alias ?? "",
    bio: profile.bio ?? "",
    weight: bodyWeightText(profile.weight, unit),
    fitnessLevel: profile.fitnessLevel ?? "",
    trainingFrequency: profile.trainingFrequency ?? "",
  };
}

function problemOf(
  changed: Partial<ProfileForm>,
  unit: BodyWeightUnit,
  language: string,
): ProfileProblem | null {
  const { displayName, alias, bio, weight } = changed;
  if (displayName !== undefined) {
    const maxLength = ACCOUNT_LIMITS.displayNameMaxLength;
    if (displayName.length === 0 || displayName.length > maxLength) {
      return { messageKey: "settings.profile.errors.displayName", values: { max: maxLength } };
    }
  }
  if (
    alias !== undefined &&
    (alias.length < ACCOUNT_LIMITS.aliasMinLength ||
      alias.length > ACCOUNT_LIMITS.aliasMaxLength ||
      !ALIAS_PATTERN.test(alias))
  ) {
    return {
      messageKey: "settings.profile.errors.alias",
      values: { min: ACCOUNT_LIMITS.aliasMinLength, max: ACCOUNT_LIMITS.aliasMaxLength },
    };
  }
  if (bio !== undefined && bio.length > ACCOUNT_LIMITS.bioMaxLength) {
    return {
      messageKey: "settings.profile.errors.bio",
      values: { max: ACCOUNT_LIMITS.bioMaxLength },
    };
  }
  if (weight !== undefined) {
    const { min, max } = BODY_WEIGHT_KG_LIMITS;
    // An emptied field isn't a weight: entries are removed in Measurements.
    const kg = bodyWeightKg(weight, unit);
    if (kg === null || kg < min || kg > max) {
      return {
        messageKey: "settings.profile.errors.weightRange",
        values: {
          min: formatBodyWeight(min, unit, language, "up"),
          max: formatBodyWeight(max, unit, language, "down"),
        },
      };
    }
  }
  return null;
}

/**
 * What to send for an edited profile: only the fields that differ from the stored
 * ones, so a value the athlete left alone can't make the others fail.
 */
export function profileChanges(
  profile: UserProfile,
  form: ProfileForm,
  unit: BodyWeightUnit,
  language: string,
): { changes: UpdateProfileRequest } | { problem: ProfileProblem } {
  const stored = profileForm(profile, unit);
  const changed = Object.fromEntries(
    (Object.entries(form) as Array<[keyof ProfileForm, string]>)
      .map(([field, value]) => [field, value.trim()] as const)
      .filter(([field, value]) => value !== stored[field]),
  ) as Partial<ProfileForm>;

  const problem = problemOf(changed, unit, language);
  if (problem) {
    return { problem };
  }
  const { weight, fitnessLevel, trainingFrequency, ...texts } = changed;
  return {
    changes: {
      ...texts,
      ...(weight === undefined ? {} : { weight: bodyWeightKg(weight, unit)!, weightUnit: "kg" }),
      ...(fitnessLevel
        ? { fitnessLevel: fitnessLevel as UpdateProfileRequest["fitnessLevel"] }
        : {}),
      ...(trainingFrequency
        ? { trainingFrequency: trainingFrequency as UpdateProfileRequest["trainingFrequency"] }
        : {}),
    },
  };
}

/** What went wrong with a refused save; anything unexpected gets the general text. */
export function profileSaveProblem(code: string | null): ProfileProblem {
  switch (code) {
    case "E.ALIAS_CHANGE_RATE_LIMITED":
      return {
        messageKey: "settings.profile.errors.aliasTooSoon",
        values: { days: ACCOUNT_LIMITS.aliasChangeIntervalDays },
      };
    case "E.PROFILE_UPDATE_FAILED":
      return { messageKey: "settings.profile.errors.aliasUnavailable" };
    default:
      return { messageKey: "settings.profile.saveError" };
  }
}
