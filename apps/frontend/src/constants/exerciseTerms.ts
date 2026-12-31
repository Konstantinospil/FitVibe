import type { Equipment, ExerciseMeasure } from "@fitvibe/contracts";

/** Text keys of the fixed values that describe an exercise (ADR-085). */
export const measureNameKey = (measure: ExerciseMeasure) => `exerciseTerms.measures.${measure}`;
export const equipmentNameKey = (equipment: Equipment) => `exerciseTerms.equipment.${equipment}`;
