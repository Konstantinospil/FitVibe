import { TRAINING_DATA_CONFIG } from "../../config/trainingSurfaces";

/** Energy used in a workout as typed: nothing is null, and anything but a whole number in range undefined. */
export function parseCalories(text: string): number | null | undefined {
  if (!text.trim()) {
    return null;
  }
  const value = Number(text);
  return Number.isInteger(value) && value >= 1 && value <= TRAINING_DATA_CONFIG.caloriesMaxKcal
    ? value
    : undefined;
}
