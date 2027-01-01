import { HttpError } from "../../utils/http.js";
import { PROGRAM_LIMITS, TAPER_PHASE, type ProgramVariantInput } from "./programs.schemas.js";

const DECIMAL_BASE = 10;

const isWithin = (value: number, bounds: { min: number; max: number }) =>
  value >= bounds.min && value <= bounds.max;

const hasStoredPrecision = (value: number) =>
  Number(value.toFixed(PROGRAM_LIMITS.loadFactor.decimals)) === value;

function invalidVariant(variantIndex: number, message: string): HttpError {
  return new HttpError(422, "E.PROGRAM.INVALID_VARIANT", message, { variantIndex });
}

/** The first rule a variant breaks, or null (US-4.7-AC01). */
function brokenRule({ phases, weeks, ...variant }: ProgramVariantInput): string | null {
  const { weeks: weekLimits, sessionsPerWeek, loadFactor } = PROGRAM_LIMITS;

  if (phases.some((phase) => phase.weeks < weekLimits.min)) {
    return `A phase has at least ${weekLimits.min} week`;
  }
  const weekCount = phases.reduce((sum, phase) => sum + phase.weeks, 0);
  if (!isWithin(weekCount, weekLimits)) {
    return `A variant has ${weekLimits.min} to ${weekLimits.max} weeks`;
  }
  if (phases.findIndex((phase) => phase.kind === TAPER_PHASE) !== phases.length - 1) {
    return "The taper is the last phase, and the only one";
  }
  if (!isWithin(variant.sessions_per_week, sessionsPerWeek)) {
    return `A week has ${sessionsPerWeek.min} to ${sessionsPerWeek.max} sessions`;
  }
  if (weeks.length !== weekCount) {
    return "The phases and the weeks must have the same length";
  }
  if (weeks.some((week) => week.sessions.length !== variant.sessions_per_week)) {
    return "Every week has the variant's number of sessions";
  }
  const factors = weeks.flatMap((week) => week.sessions.map((session) => session.load_factor));
  if (!factors.every((factor) => isWithin(factor, loadFactor) && hasStoredPrecision(factor))) {
    const step = 1 / DECIMAL_BASE ** loadFactor.decimals;
    return `A load factor is ${loadFactor.min} to ${loadFactor.max} in steps of ${step}`;
  }
  return null;
}

/** Refuses variants that break a training rule with 422, naming the first one (US-4.7-AC01). */
export function assertValidVariants(variants: ProgramVariantInput[]): void {
  const { min, max } = PROGRAM_LIMITS.variants;
  if (!isWithin(variants.length, { min, max })) {
    throw new HttpError(
      422,
      "E.PROGRAM.INVALID_VARIANT",
      `A program has ${min} to ${max} variants`,
    );
  }
  variants.forEach((variant, index) => {
    const message = brokenRule(variant);
    if (message) {
      throw invalidVariant(index, message);
    }
  });
}
