export type UserStatus =
  "pending_verification" | "active" | "suspended" | "banned" | "pending_deletion" | "deleted";

export type SessionStatus = "planned" | "in_progress" | "completed" | "canceled";

export type SessionVisibility = "private" | "followers" | "link" | "public";

/** ADR-042: only completed sets are performed work. */
export type SessionSetStatus = "planned" | "completed" | "skipped";
/** ADR-042: whether a set belongs to the plan or was added while training. */
export type SessionSetSource = "prescribed" | "added";
/** ADR-042: how a completed session ended. Neither outcome counts as failure. */
export type SessionCompletionOutcome = "completed" | "stopped_early";
/** ADR-043: an exercise is done when its sets are; skipping is explicit. */
export type SessionExerciseStatus = "planned" | "skipped";
/** ADR-046: an interval block times work and rest; a circuit runs its members back to back. */
export type SessionBlockKind = "interval" | "circuit";

/** ADR-083: which distance units suit an exercise. */
export type DistanceProfile = "route" | "pool" | "short" | "erg";

export type UserLanguage = "en" | "de" | "fr" | "es" | "el";

export type MeasurementSystem = "metric" | "imperial";

/** ADR-084: lifted weight; plates and dumbbells aren't marked in stones. */
export type LoadUnit = "kg" | "lb";
/** ADR-084: body weight; "st" is stones and pounds. */
export type BodyWeightUnit = LoadUnit | "st";

export interface UserPreferences {
  language: UserLanguage;
  /** Distances and lengths, and the weight units until the athlete chooses them. */
  measurementSystem: MeasurementSystem;
  bodyWeightUnit: BodyWeightUnit;
  loadUnit: LoadUnit;
}

export type UpdateUserPreferences = Partial<UserPreferences>;
