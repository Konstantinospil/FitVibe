import type { MeasurementSystem } from "./load";
import {
  DISTANCE_UNITS,
  defaultDistanceUnit,
  type DistanceProfile,
  type DistanceUnit,
} from "./distance";

/** What decides an exercise's distance unit; sessions and the catalogue both provide it. */
export interface DistanceExercise {
  id?: string | null;
  profile?: DistanceProfile | null;
}

const STORAGE_KEY = "fitvibe:distance-units";
const NOTHING_REMEMBERED = "{}";

/** Keeps the choices for the visit when storage is blocked. */
let visitChoices = NOTHING_REMEMBERED;
const listeners = new Set<() => void>();

/** The choices as stored, so a component can tell whether they changed. */
export function distanceUnitSnapshot(): string {
  try {
    return localStorage.getItem(STORAGE_KEY) ?? NOTHING_REMEMBERED;
  } catch {
    return visitChoices;
  }
}

export function subscribeToDistanceUnits(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function readChoices(): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(distanceUnitSnapshot());
    return parsed && typeof parsed === "object" ? { ...parsed } : {};
  } catch {
    return {};
  }
}

/** The unit last chosen for this exercise on this device, or the one that suits it. */
export function distanceUnitFor(
  exercise: DistanceExercise,
  system: MeasurementSystem,
): DistanceUnit {
  const chosen = exercise.id ? readChoices()[exercise.id] : undefined;
  return (
    DISTANCE_UNITS.find((unit) => unit === chosen) ?? defaultDistanceUnit(exercise.profile, system)
  );
}

/** Remembers a choice; going back to the default follows the athlete's preference again. */
export function rememberDistanceUnit(
  { id, profile }: DistanceExercise,
  system: MeasurementSystem,
  unit: DistanceUnit,
): void {
  if (!id) {
    return;
  }
  const choices = readChoices();
  if (unit === defaultDistanceUnit(profile, system)) {
    delete choices[id];
  } else {
    choices[id] = unit;
  }
  visitChoices = JSON.stringify(choices);
  try {
    localStorage.setItem(STORAGE_KEY, visitChoices);
  } catch {
    // Storage can be full or blocked; the choice then lasts for the visit.
  }
  listeners.forEach((listener) => listener());
}
