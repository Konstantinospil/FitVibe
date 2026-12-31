import type { Equipment, ExerciseMeasure } from "@fitvibe/contracts";

/** Text keys of the fixed values that describe an exercise (ADR-085). Only the Library loads them. */
export const measureNameKey = (measure: ExerciseMeasure) => `exerciseLibrary.measures.${measure}`;
export const equipmentNameKey = (equipment: Equipment) => `exerciseLibrary.equipment.${equipment}`;
