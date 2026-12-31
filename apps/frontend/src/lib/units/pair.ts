/**
 * A quantity entered as whole big units and a rest in small ones: stones and pounds, feet
 * and inches (ADR-084). A field keeps both in one text, "11/6.5", so an empty half stays empty.
 */
import { roundTo, type RoundingMode } from "../math/round";

const SEPARATOR = "/";
const DECIMAL_NUMBER = /^\d+(?:\.(\d+))?$/;

/** A typed number with at most the accepted decimals; null for anything else. */
export function typedNumber(text: string, decimals: number): number | null {
  const match = DECIMAL_NUMBER.exec(text.trim());
  return match && (match[1]?.length ?? 0) <= decimals ? Number(text) : null;
}

export function splitPair(text: string): { whole: string; rest: string } {
  const [whole = "", rest = ""] = text.split(SEPARATOR);
  return { whole, rest };
}

export const joinPair = (whole: string, rest: string): string =>
  whole || rest ? `${whole}${SEPARATOR}${rest}` : "";

/** Rounds before splitting, so 13.97 lb becomes the next stone, not "14 lb". */
export function toPair(
  total: number,
  size: number,
  decimals: number,
  mode?: RoundingMode,
): { whole: number; rest: number } {
  const rounded = roundTo(total, decimals, mode);
  const whole = Math.floor(rounded / size);
  return { whole, rest: roundTo(rounded - whole * size, decimals) };
}

/** A pair's text → the total in small units, `size` to a big one; null when it isn't one. */
export function pairTotal(text: string, size: number, decimals: number): number | null {
  const { whole, rest } = splitPair(text);
  if (!whole && !rest) {
    return null;
  }
  const big = typedNumber(whole || "0", 0);
  const small = typedNumber(rest || "0", decimals);
  return big === null || small === null || small >= size ? null : big * size + small;
}
