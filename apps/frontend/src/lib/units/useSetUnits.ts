import { useSyncExternalStore } from "react";
import { useLoadUnit } from "../../hooks/useLoadUnit";
import {
  distanceUnitFor,
  distanceUnitSnapshot,
  subscribeToDistanceUnits,
  type DistanceExercise,
} from "./exerciseDistanceUnit";
import type { LoadUnit } from "./load";
import type { DistanceUnit } from "./distance";

/** The units in which a set's values are entered and shown. */
export interface SetUnits {
  load: LoadUnit;
  distance: DistanceUnit;
}

/** The athlete's units per exercise; follows a distance unit chosen elsewhere on the page. */
export function useSetUnits() {
  const { unit: loadUnit, system, ready } = useLoadUnit();
  useSyncExternalStore(subscribeToDistanceUnits, distanceUnitSnapshot, distanceUnitSnapshot);
  const unitsFor = (exercise: DistanceExercise): SetUnits => ({
    load: loadUnit,
    distance: distanceUnitFor(exercise, system),
  });
  return { unitsFor, loadUnit, system, ready };
}
