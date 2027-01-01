import { z } from "zod";

/**
 * A workout's name has the bounds of a session title, so a session's title
 * always fits and a planned session can take the workout's name (ADR-052).
 */
export const WORKOUT_NAME_LIMITS = { minLength: 2, maxLength: 100 } as const;

/** Workouts per Library page when the client doesn't ask for a number. */
export const WORKOUT_LIST_DEFAULT_LIMIT = 20;
/** Most workouts one Library request returns. */
export const WORKOUT_LIST_MAX_LIMIT = 50;

export const WORKOUT_VISIBILITIES = ["private", "public"] as const;
export const LIBRARY_LIST_SCOPES = ["mine", "public"] as const;
/** Workouts also have a global list (ADR-086). */
export const WORKOUT_LIST_SCOPES = [...LIBRARY_LIST_SCOPES, "global"] as const;

/** Also the name of a training program and its variants (ADR-081). */
export const workoutNameSchema = z
  .string()
  .trim()
  .min(WORKOUT_NAME_LIMITS.minLength, "WORKOUT_NAME_INVALID")
  .max(WORKOUT_NAME_LIMITS.maxLength, "WORKOUT_NAME_INVALID");

export const saveWorkoutSchema = z
  .object({
    session_id: z.string().uuid(),
    name: workoutNameSchema.optional(),
  })
  .strict();

export const updateWorkoutSchema = z
  .object({
    name: workoutNameSchema.optional(),
    visibility: z.enum(WORKOUT_VISIBILITIES).optional(),
  })
  .strict()
  .refine((value) => value.name !== undefined || value.visibility !== undefined, {
    message: "Provide a name or a visibility",
  });

export const planWorkoutSchema = z
  .object({
    planned_at: z.string().datetime(),
  })
  .strict();

/** One list of the Library, a page at a time; also for programs (ADR-081). */
export const listProgramsSchema = z
  .object({
    scope: z.enum(LIBRARY_LIST_SCOPES),
    limit: z.coerce
      .number()
      .int()
      .min(1)
      .max(WORKOUT_LIST_MAX_LIMIT)
      .default(WORKOUT_LIST_DEFAULT_LIMIT),
    offset: z.coerce.number().int().min(0).default(0),
  })
  .strict();

export const listWorkoutsSchema = listProgramsSchema.extend({
  scope: z.enum(WORKOUT_LIST_SCOPES),
});
