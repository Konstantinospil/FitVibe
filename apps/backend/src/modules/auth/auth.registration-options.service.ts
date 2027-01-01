import { db } from "../../db/connection.js";
import { getParameters } from "../parameters/parameters.runtime.js";
import { HttpError } from "../../utils/http.js";

interface RegistrationReferenceRow {
  code: string;
  description: string;
}

interface RangeAttributeRow {
  key: string;
  min_value: number | string | null;
  max_value: number | string | null;
}

export interface RegistrationReferenceOption {
  code: string;
  description: string;
}

export interface RegistrationOptions {
  genders: RegistrationReferenceOption[];
  fitnessLevels: RegistrationReferenceOption[];
  weight: {
    minKg: number;
    maxKg: number;
  };
  /** Asked for only while the catalogue has it; optional for the athlete. */
  height?: { minCm: number; maxCm: number };
  /** Ages with a legal effect (ADR-080); the date of birth is checked against the first. */
  ages: { minimumYears: number; adultYears: number };
}

function parseConfiguredNumber(value: number | string | null, fieldName: string): number {
  const parsed = typeof value === "number" ? value : Number(value);
  if (value === null || !Number.isFinite(parsed)) {
    throw new HttpError(
      500,
      "REGISTRATION_REFERENCE_DATA_MISSING",
      `${fieldName} is not configured`,
    );
  }
  return parsed;
}

const numberOrNull = (value: number | string | null | undefined): number | null =>
  value === null || value === undefined ? null : Number(value);

export async function getRegistrationOptions(): Promise<RegistrationOptions> {
  const [genderRows, fitnessRows, bodyAttributes] = await Promise.all([
    db<RegistrationReferenceRow>("genders").select("code", "description").orderBy("code", "asc"),
    db<RegistrationReferenceRow>("fitness_levels")
      .select("code", "description")
      .orderBy("code", "asc"),
    db<RangeAttributeRow>("bio_attributes")
      .select("key", "min_value", "max_value")
      .whereIn("key", ["weight_kg", "height_cm"]),
  ]);
  const weightAttribute = bodyAttributes.find((row) => row.key === "weight_kg");
  const heightAttribute = bodyAttributes.find((row) => row.key === "height_cm");

  if (!weightAttribute) {
    throw new HttpError(
      500,
      "REGISTRATION_REFERENCE_DATA_MISSING",
      "Weight reference data is not configured",
    );
  }

  const ages = getParameters();
  const minKg = parseConfiguredNumber(weightAttribute.min_value, "weight minKg");
  const maxKg = parseConfiguredNumber(weightAttribute.max_value, "weight maxKg");

  // Height is optional, so a gap in its catalogue entry must not stop registration.
  const minCm = numberOrNull(heightAttribute?.min_value);
  const maxCm = numberOrNull(heightAttribute?.max_value);

  if (minKg >= maxKg) {
    throw new HttpError(
      500,
      "REGISTRATION_REFERENCE_DATA_INVALID",
      "Configured weight range is invalid",
    );
  }

  return {
    genders: genderRows.map((row) => ({
      code: row.code,
      description: row.description,
    })),
    fitnessLevels: fitnessRows.map((row) => ({
      code: row.code,
      description: row.description,
    })),
    weight: { minKg, maxKg },
    ...(minCm !== null && maxCm !== null ? { height: { minCm, maxCm } } : {}),
    ages: { minimumYears: ages.min_account_age_years, adultYears: ages.adult_age_years },
  };
}

export async function assertRegistrationReferenceValues(input: {
  gender?: string;
  fitnessLevel?: string;
  weightKg?: number;
  heightCm?: number;
}): Promise<void> {
  const options = await getRegistrationOptions();

  if (input.gender && !options.genders.some((option) => option.code === input.gender)) {
    throw new HttpError(422, "VALIDATION_ERROR", "Unsupported gender reference value");
  }

  if (
    input.fitnessLevel &&
    !options.fitnessLevels.some((option) => option.code === input.fitnessLevel)
  ) {
    throw new HttpError(422, "VALIDATION_ERROR", "Unsupported fitness level reference value");
  }

  if (
    input.weightKg !== undefined &&
    (input.weightKg < options.weight.minKg || input.weightKg > options.weight.maxKg)
  ) {
    throw new HttpError(422, "VALIDATION_ERROR", "Weight is outside the configured range");
  }

  const { heightCm } = input;
  if (
    heightCm !== undefined &&
    (!options.height || heightCm < options.height.minCm || heightCm > options.height.maxCm)
  ) {
    throw new HttpError(422, "VALIDATION_ERROR", "Height is outside the configured range");
  }
}
