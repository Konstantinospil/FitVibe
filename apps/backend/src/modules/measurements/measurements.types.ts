export type MeasurementUnitType =
  "length" | "weight" | "volume" | "ratio" | "count" | "time" | "power" | "percentage";

/** The units a definition can use; values are always metric (ADR-084). Other kinds are free. */
export const METRIC_UNITS: Partial<Record<MeasurementUnitType, readonly string[]>> = {
  length: ["mm", "cm", "m", "km"],
  weight: ["g", "kg"],
  volume: ["ml", "l"],
};

export type DerivedOperator = "ratio";

export interface MeasurementAttribute {
  id: string;
  key: string;
  normalizedKey: string;
  label: string;
  description: string | null;
  unitType: MeasurementUnitType;
  granularity: string;
  minValue: number | null;
  maxValue: number | null;
  isDefault: boolean;
  derivedFromAId: string | null;
  derivedFromBId: string | null;
  derivedOperator: DerivedOperator | null;
  createdAt: string;
  updatedAt: string;
}

export interface MeasurementValue {
  attributeId: string;
  valueNumber: number;
  measuredAt: string;
}

export interface MeasurementAttributeWithLatestValue extends MeasurementAttribute {
  latestValue: MeasurementValue | null;
  isVisible: boolean;
}

export interface MeasurementAttributeCreateInput {
  key?: string;
  label: string;
  description?: string | null;
  unitType: MeasurementUnitType;
  granularity: string;
  minValue?: number | null;
  maxValue?: number | null;
  derivedFromAId?: string | null;
  derivedFromBId?: string | null;
  derivedOperator?: DerivedOperator | null;
}

/** One recorded value with what is needed to show it. */
export interface RecordedMeasurement {
  id: string;
  category: "bio" | "perf";
  key: string;
  label: string;
  unitType: MeasurementUnitType;
  granularity: string;
  valueNumber: number;
  measuredAt: string;
}
