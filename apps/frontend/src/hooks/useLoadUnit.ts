import { useQuery } from "@tanstack/react-query";
import { getUserPreferences } from "../services/accountApi";
import type { BodyWeightUnit } from "../lib/units/bodyWeight";
import { loadUnitFor, type LoadUnit, type MeasurementSystem } from "../lib/units/load";
import { TRAINING_DATA_CONFIG } from "../config/trainingSurfaces";

export interface LoadUnitState {
  /** Lifted weight. */
  unit: LoadUnit;
  bodyWeight: BodyWeightUnit;
  /** Distances and lengths. */
  system: MeasurementSystem;
  /**
   * False while the preference loads: weight fields wait, so a number typed in one
   * unit is never read in the other. A failed request falls back to kilograms.
   */
  ready: boolean;
}

/**
 * The athlete's units from their preferences (issue 89, ADR-084). Shares the Settings
 * cache (["settings", "preferences"]), so a change there applies everywhere.
 */
export function useLoadUnit(): LoadUnitState {
  const preferences = useQuery({
    queryKey: ["settings", "preferences"],
    queryFn: getUserPreferences,
    staleTime: TRAINING_DATA_CONFIG.standardQueryStaleMs,
  });
  const system = preferences.data?.measurementSystem ?? "metric";
  return {
    unit: preferences.data?.loadUnit ?? loadUnitFor(system),
    bodyWeight: preferences.data?.bodyWeightUnit ?? loadUnitFor(system),
    system,
    ready: preferences.isSuccess || preferences.isError,
  };
}
