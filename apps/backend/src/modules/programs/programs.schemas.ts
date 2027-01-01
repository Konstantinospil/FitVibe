import { z } from "zod";
import { WORKOUT_VISIBILITIES, workoutNameSchema } from "../workouts/workouts.schemas.js";

/** Bounds of a training program (US-4.7-AC01, ADR-081); the migration's checks mirror them. */
export const PROGRAM_LIMITS = {
  descriptionMaxLength: 2000,
  variants: { min: 1, max: 10 },
  weeks: { min: 1, max: 52 },
  sessionsPerWeek: { min: 1, max: 7 },
  loadFactor: { min: 0.1, max: 3, decimals: 2 },
} as const;

/** The type athletes can create today; rotation and repeating follow with US-4.9. */
export const DURATION_PROGRAM_TYPE = "duration";

/** The last phase of every duration-based variant, and never an earlier one. */
export const TAPER_PHASE = "tapering";
export const PROGRAM_PHASE_KINDS = ["build_up", "strengthening", TAPER_PHASE] as const;

// Only the shape is checked here (400). The training rules are checked in
// programs.rules.ts, which answers 422 and names the variant (US-4.7-AC01).
const variantSchema = z
  .object({
    name: workoutNameSchema,
    sessions_per_week: z.number().int(),
    phases: z.array(
      z.object({ kind: z.enum(PROGRAM_PHASE_KINDS), weeks: z.number().int() }).strict(),
    ),
    /** One entry per week, in order; each lists that week's sessions in order. */
    weeks: z.array(
      z
        .object({
          sessions: z.array(
            z.object({ workout_id: z.string().uuid(), load_factor: z.number() }).strict(),
          ),
        })
        .strict(),
    ),
  })
  .strict();

const descriptionSchema = z
  .string()
  .trim()
  .max(PROGRAM_LIMITS.descriptionMaxLength)
  .nullable()
  .transform((value) => value || null);

export const createProgramSchema = z
  .object({
    name: workoutNameSchema,
    description: descriptionSchema.optional(),
    type: z.literal(DURATION_PROGRAM_TYPE),
    variants: z.array(variantSchema),
  })
  .strict();

export const updateProgramSchema = z
  .object({
    name: workoutNameSchema.optional(),
    description: descriptionSchema.optional(),
    visibility: z.enum(WORKOUT_VISIBILITIES).optional(),
    /** Replaces every variant. */
    variants: z.array(variantSchema).optional(),
  })
  .strict()
  .refine((value) => Object.values(value).some((field) => field !== undefined), {
    message: "Provide at least one change",
  });

export type ProgramVariantInput = z.infer<typeof variantSchema>;
export type CreateProgramInput = z.infer<typeof createProgramSchema>;
export type UpdateProgramInput = z.infer<typeof updateProgramSchema>;
