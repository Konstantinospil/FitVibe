import type { UpdateProfileRequest, UserProfile } from "../../services/accountApi";
import { ACCOUNT_LIMITS } from "../../config/account";
import {
  BODY_WEIGHT_INPUT_DECIMALS,
  bodyWeightBounds,
  KG_PER_LB,
  type LoadUnit,
} from "../units/load";

/** The profile fields as typed in Settings (FR-009). */
export interface ProfileForm {
  displayName: string;
  alias: string;
  bio: string;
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
const TRAILING_ZERO_DECIMALS = /\.0+$/;

/** A stored body weight as the field shows it, in the athlete's unit. */
export function weightInput(storedKg: number | null | undefined, unit: LoadUnit): string {
  if (storedKg === null || storedKg === undefined) {
    return "";
  }
  return unit === "lb"
    ? (storedKg / KG_PER_LB).toFixed(BODY_WEIGHT_INPUT_DECIMALS).replace(TRAILING_ZERO_DECIMALS, "")
    : String(storedKg);
}

export function profileForm(profile: UserProfile, unit: LoadUnit): ProfileForm {
  return {
    displayName: profile.displayName ?? "",
    alias: profile.alias ?? "",
    bio: profile.bio ?? "",
    weight: weightInput(profile.weight, unit),
    fitnessLevel: profile.fitnessLevel ?? "",
    trainingFrequency: profile.trainingFrequency ?? "",
  };
}

function problemOf(changed: Partial<ProfileForm>, unit: LoadUnit): ProfileProblem | null {
  const { displayName, alias, bio, weight } = changed;
  const { min, max } = bodyWeightBounds(unit);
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
    const value = Number(weight);
    const decimals = weight.split(".")[1]?.length ?? 0;
    // An emptied field isn't a weight: entries are removed in Measurements.
    if (weight === "" || !(value >= min && value <= max) || decimals > BODY_WEIGHT_INPUT_DECIMALS) {
      return { messageKey: "settings.profile.errors.weight", values: { min, max, unit } };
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
  unit: LoadUnit,
): { changes: UpdateProfileRequest } | { problem: ProfileProblem } {
  const stored = profileForm(profile, unit);
  const changed = Object.fromEntries(
    (Object.entries(form) as Array<[keyof ProfileForm, string]>)
      .map(([field, value]) => [field, value.trim()] as const)
      .filter(([field, value]) => value !== stored[field]),
  ) as Partial<ProfileForm>;

  const problem = problemOf(changed, unit);
  if (problem) {
    return { problem };
  }
  const { weight, fitnessLevel, trainingFrequency, ...texts } = changed;
  return {
    changes: {
      ...texts,
      ...(weight === undefined ? {} : { weight: Number(weight), weightUnit: unit }),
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
