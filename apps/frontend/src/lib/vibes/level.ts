/** Vibe levels keep one decimal, so slow gains and decay stay visible (ADR-061). */
const LEVEL_DECIMALS = 1;

export interface VibeLevelFormat {
  level: (value: number) => string;
  change: (value: number) => string;
}

/** The one way every page writes a Vibe level and its change. */
export function vibeLevelFormat(language: string): VibeLevelFormat {
  const level = new Intl.NumberFormat(language, { maximumFractionDigits: LEVEL_DECIMALS });
  const change = new Intl.NumberFormat(language, {
    maximumFractionDigits: LEVEL_DECIMALS,
    signDisplay: "exceptZero",
  });
  return { level: (value) => level.format(value), change: (value) => change.format(value) };
}
