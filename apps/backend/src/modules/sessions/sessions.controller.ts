import type { Request, Response } from "express";
import { timeRangeSchema } from "../../utils/days.js";
import { HttpError, readRouteParam, requireUser, requireUserId } from "../../utils/http.js";
import { z } from "zod";
import {
  getAll,
  getOne,
  getSessionVibeChanges,
  createOne,
  updateOne,
  cancelOne,
  reopenOne,
  cloneOne,
  applyRecurrence,
} from "./sessions.service.js";
import { correctOne } from "./sessions.correction.service.js";
import { getSessionEstimate } from "./sessions.estimation.service.js";
import { listSessionMarks } from "./sessions.marks.service.js";
import {
  ADDED_EXERCISE_POSITIONS,
  addExercise,
  addSet,
  pauseSession,
  recordSet,
  restartSetTimer,
  resumeSession,
  skipExercise,
} from "./sessions.execution.service.js";
import { getIdempotencyKey, handleIdempotentRequest } from "../common/idempotency.helpers.js";
import { SESSION_CALORIES_MAX, SESSION_DURATION_LIMITS } from "./sessions.schedule.js";
import { HEART_RATE_LIMITS, RPE_LIMITS, SESSION_TEXT_LIMITS } from "./sessions.normalization.js";
import {
  INTAKE_KINDS,
  INTAKE_LIMITS,
  addIntakeEntry,
  deleteIntakeEntry,
  intakeMaxAmount,
} from "./sessions.intake.service.js";
import type { IntakeKind, SessionBlockKind } from "./sessions.types.js";
import { SESSION_BLOCK_KINDS, SESSION_BLOCK_LIMITS } from "./sessions.blocks.js";
import {
  SESSION_PHOTO_CACHE_CONTROL,
  deleteSessionPhoto,
  readSessionPhoto,
  saveSessionPhoto,
} from "./sessions.photo.service.js";

/** Most exercises and sets one workout may hold in a request. */
const SESSION_SIZE_LIMITS = { exercises: 50, setsPerExercise: 100, sets: 5000 } as const;

/** One water (ml) or food-energy (kcal) entry, within its kind's limit (ADR-045). */
const intakeEntrySchema = z
  .object({
    kind: z.enum(INTAKE_KINDS as [IntakeKind, ...IntakeKind[]]),
    amount: z.number().int().min(1),
  })
  .strict()
  .refine((entry) => entry.amount <= intakeMaxAmount(entry.kind), {
    message: "amount is above the limit for this kind",
    path: ["amount"],
  });

const noteSchema = z.string().max(SESSION_TEXT_LIMITS.noteMaxLength).nullable().optional();
const setNoteSchema = z.string().max(SESSION_TEXT_LIMITS.setNoteMaxLength).nullable().optional();

const statusEnum = z.enum(["planned", "in_progress", "completed", "canceled"]);
const visibilityEnum = z.enum(["private", "followers", "public", "link"]);
const setStatusEnum = z.enum(["planned", "completed", "skipped"]);
const setSourceEnum = z.enum(["prescribed", "added"]);
const completionOutcomeEnum = z.enum(["completed", "stopped_early"]);

const titleSchema = z
  .string()
  .trim()
  .min(2, "SESSION_INVALID_PLAN")
  .max(100, "SESSION_INVALID_PLAN");

const intervalPattern =
  /^(?:P(?!$)(?:\d+Y)?(?:\d+M)?(?:\d+D)?(?:T(?:\d+H)?(?:\d+M)?(?:\d+S)?)?|(?:\d{2}):(?:\d{2})(?::(?:\d{2}))?)$/;

const intervalSchema = z
  .string()
  .regex(intervalPattern, "Interval must be ISO-8601 or HH:MM[:SS] format")
  .nullable()
  .optional();

const extrasSchema = z.record(z.string(), z.unknown()).optional();

const plannedAttributesSchema = z
  .object({
    sets: z.number().int().min(0).nullable().optional(),
    reps: z.number().int().min(0).nullable().optional(),
    load: z.number().min(0).nullable().optional(),
    distance_m: z.number().min(0).nullable().optional(),
    duration: intervalSchema,
    rpe: z.number().int().min(RPE_LIMITS.min).max(RPE_LIMITS.max).nullable().optional(),
    rest: intervalSchema,
    extras: extrasSchema,
  })
  .strict();

const actualAttributesSchema = plannedAttributesSchema.extend({
  recorded_at: z.string().datetime().nullable().optional(),
});

/** A completed set's heart rate (issue 89); not part of a prescription. */
const heartRateSchema = z
  .number()
  .int()
  .min(HEART_RATE_LIMITS.min)
  .max(HEART_RATE_LIMITS.max)
  .nullable()
  .optional();

const performedMetricFields = {
  reps: z.number().int().min(0).nullable().optional(),
  weight_kg: z.number().min(0).nullable().optional(),
  distance_m: z.number().min(0).nullable().optional(),
  duration_sec: z.number().int().min(0).nullable().optional(),
  rpe: z.number().int().min(RPE_LIMITS.min).max(RPE_LIMITS.max).nullable().optional(),
};

const setMetricFields = {
  ...performedMetricFields,
  rest_sec: z.number().int().min(0).nullable().optional(),
};

/** A set's prescription (ADR-042); the top-level set fields hold performed values. */
const plannedSetValuesSchema = z.object(setMetricFields).strict();

const sessionSetSchema = z
  .object({
    id: z.string().uuid().optional(),
    order: z.number().int().min(1),
    status: setStatusEnum.optional(),
    source: setSourceEnum.optional(),
    planned: plannedSetValuesSchema.nullable().optional(),
    reps: z.number().int().min(0).nullable().optional(),
    weight_kg: z.number().min(0).nullable().optional(),
    distance_m: z.number().min(0).nullable().optional(),
    duration_sec: z.number().int().min(0).nullable().optional(),
    rpe: z.number().int().min(RPE_LIMITS.min).max(RPE_LIMITS.max).nullable().optional(),
    rest_sec: z.number().int().min(0).nullable().optional(),
    heart_rate_bpm: heartRateSchema,
    work_sec: z.number().int().min(0).nullable().optional(),
    extras: extrasSchema,
    recorded_at: z.string().datetime().nullable().optional(),
    notes: setNoteSchema,
  })
  .strict();

const sessionExerciseSchema = z
  .object({
    id: z.string().uuid().optional(),
    exercise_id: z.string().uuid().nullable().optional(),
    order: z.number().int().min(1),
    status: z.enum(["planned", "skipped"]).optional(),
    source: setSourceEnum.optional(),
    notes: noteSchema,
    planned: plannedAttributesSchema.nullable().optional(),
    actual: actualAttributesSchema.nullable().optional(),
    sets: z.array(sessionSetSchema).max(SESSION_SIZE_LIMITS.setsPerExercise).optional(),
    /** ADR-046: the `ref` of this exercise's block in the same request. */
    block_ref: z.number().int().min(1).nullable().optional(),
  })
  .strict();

const blockRestSchema = z
  .number()
  .int()
  .min(0)
  .max(SESSION_BLOCK_LIMITS.maxRestSec)
  .nullable()
  .optional();

/** ADR-046: an interval or circuit block; structure is checked by the service. */
const sessionBlockSchema = z
  .object({
    ref: z.number().int().min(1),
    kind: z.enum(SESSION_BLOCK_KINDS as [SessionBlockKind, ...SessionBlockKind[]]),
    name: z.string().trim().max(SESSION_BLOCK_LIMITS.nameMaxLength).nullable().optional(),
    rounds: z.number().int().min(1).max(SESSION_BLOCK_LIMITS.maxRounds),
    work_sec: z
      .number()
      .int()
      .min(SESSION_BLOCK_LIMITS.minWorkSec)
      .max(SESSION_BLOCK_LIMITS.maxWorkSec)
      .nullable()
      .optional(),
    rest_sec: blockRestSchema,
    round_rest_sec: blockRestSchema,
  })
  .strict();

const blocksSchema = z.array(sessionBlockSchema).max(SESSION_BLOCK_LIMITS.maxBlocks).optional();

const plannedDurationSchema = z
  .number()
  .int()
  .min(SESSION_DURATION_LIMITS.min)
  .max(SESSION_DURATION_LIMITS.max);

/** ADR-086: only when the session is, or becomes, completed. */
const caloriesSchema = z.number().int().min(0).max(SESSION_CALORIES_MAX).nullable().optional();

const createSchema = z.object({
  /** "completed" logs a past workout in one request (ADR-042). */
  status: z.enum(["planned", "completed"]).optional(),
  completion_outcome: completionOutcomeEnum.optional(),
  plan_id: z.string().uuid().nullable().optional(),
  title: titleSchema.nullable().optional(),
  planned_at: z.string().datetime(),
  planned_duration_min: plannedDurationSchema.optional(),
  visibility: visibilityEnum.optional(),
  notes: noteSchema,
  /** ADR-044: only with status "completed". */
  result_note: noteSchema,
  calories: caloriesSchema,
  recurrence_rule: z.string().max(255).nullable().optional(),
  exercises: z.array(sessionExerciseSchema).max(SESSION_SIZE_LIMITS.exercises).optional(),
  blocks: blocksSchema,
  /** ADR-045: only with status "completed". */
  intake: z.array(intakeEntrySchema).max(INTAKE_LIMITS.maxEntriesPerLog).optional(),
});

export const CreateSessionSchema = createSchema;
/** Request schemas checked against the OpenAPI spec (tests/backend/contract). */
export const SessionExerciseInputSchema = sessionExerciseSchema;
export const SessionSetInputSchema = sessionSetSchema;
export const SessionBlockInputSchema = sessionBlockSchema;

const updateSchema = z
  .object({
    plan_id: z.string().uuid().nullable().optional(),
    title: titleSchema.nullable().optional(),
    planned_at: z.string().datetime().optional(),
    planned_duration_min: plannedDurationSchema.optional(),
    status: statusEnum.optional(),
    completion_outcome: completionOutcomeEnum.optional(),
    visibility: visibilityEnum.optional(),
    notes: noteSchema,
    /** ADR-044: only when the session is, or becomes, completed. */
    result_note: noteSchema,
    recurrence_rule: z.string().max(255).nullable().optional(),
    started_at: z.string().datetime().optional(),
    completed_at: z.string().datetime().optional(),
    calories: caloriesSchema,
    exercises: z.array(sessionExerciseSchema).max(SESSION_SIZE_LIMITS.exercises).optional(),
    blocks: blocksSchema,
  })
  .strict();

export const UpdateSessionSchema = updateSchema;

const correctedSetFields = { ...performedMetricFields, heart_rate_bpm: heartRateSchema };
const correctedIds = z.array(z.string().uuid()).max(SESSION_SIZE_LIMITS.sets).optional();

/** ADR-073: only what the athlete corrects in a completed workout. */
export const CorrectSessionSchema = z
  .object({
    performed: z
      .object({ started_at: z.string().datetime(), duration_min: plannedDurationSchema })
      .strict()
      .optional(),
    sets: z
      .array(
        z
          .object({
            id: z.string().uuid(),
            status: z.enum(["completed", "skipped"]),
            ...correctedSetFields,
          })
          .strict(),
      )
      .max(SESSION_SIZE_LIMITS.sets)
      .optional(),
    added_sets: z
      .array(z.object({ exercise_row_id: z.string().uuid(), ...correctedSetFields }).strict())
      .max(SESSION_SIZE_LIMITS.setsPerExercise)
      .optional(),
    added_exercises: z
      .array(
        z
          .object({
            exercise_id: z.string().uuid(),
            sets: z
              .array(z.object(correctedSetFields).strict())
              .max(SESSION_SIZE_LIMITS.setsPerExercise),
          })
          .strict(),
      )
      .max(SESSION_SIZE_LIMITS.exercises)
      .optional(),
    removed_set_ids: correctedIds,
    removed_exercise_row_ids: correctedIds,
  })
  .strict()
  .refine((value) => Object.values(value).some((part) => part !== undefined), {
    message: "Nothing to correct",
  });

const cloneSchema = z
  .object({
    planned_at: z.string().datetime().optional(),
    date_offset_days: z.number().int().min(-365).max(365).optional(),
    title: titleSchema.nullable().optional(),
    notes: noteSchema,
    visibility: visibilityEnum.optional(),
    recurrence_rule: z.string().max(255).nullable().optional(),
    plan_id: z.string().uuid().nullable().optional(),
    include_actual: z.boolean().optional(),
  })
  .strict()
  .refine((value) => value.planned_at === undefined || value.date_offset_days === undefined, {
    message: "Provide either planned_at or date_offset_days, not both",
    path: ["planned_at"],
  });

const recurrenceSchema = z.object({
  occurrences: z.number().int().min(1).max(52),
  offset_days: z.number().int().min(1).max(180),
  start_from: z.string().datetime().optional(),
  include_actual: z.boolean().optional(),
  plan_id: z.string().uuid().nullable().optional(),
  visibility: visibilityEnum.optional(),
  title: titleSchema.nullable().optional(),
  notes: noteSchema,
  recurrence_rule: z.string().max(255).nullable().optional(),
});

const querySchema = z.object({
  status: statusEnum.optional(),
  plan_id: z.string().uuid().optional(),
  planned_from: z.string().datetime().optional(),
  planned_to: z.string().datetime().optional(),
  search: z.string().trim().max(100).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(10),
  offset: z.coerce.number().int().min(0).max(10000).default(0),
});

export async function listSessionsHandler(req: Request, res: Response): Promise<void> {
  const userId = requireUser(req, res);
  if (!userId) {
    return;
  }

  const parsed = querySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  const result = await getAll(userId, parsed.data);
  res.json(result);
}

/** GET /sessions/marks?from&to */
export async function listSessionMarksHandler(req: Request, res: Response): Promise<void> {
  const userId = requireUserId(req);
  const range = timeRangeSchema.safeParse(req.query);
  if (!range.success) {
    throw new HttpError(400, "INVALID_RANGE", "INVALID_RANGE", range.error.flatten());
  }
  res.json({ marks: await listSessionMarks(userId, range.data.from, range.data.to) });
}

export async function getSessionHandler(req: Request, res: Response): Promise<void> {
  const userId = requireUser(req, res);
  if (!userId) {
    return;
  }

  const id = readRouteParam(req.params.id, "id");
  const result = await getOne(userId, id);
  res.json(result);
}

export async function createSessionHandler(req: Request, res: Response): Promise<void> {
  const userId = requireUser(req, res);
  if (!userId) {
    return;
  }

  getIdempotencyKey(req);
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  const handled = await handleIdempotentRequest(req, res, userId, parsed.data, async () => {
    const body = await createOne(userId, parsed.data);
    return { status: 201, body };
  });

  if (!handled) {
    const body = await createOne(userId, parsed.data);
    res.status(201).json(body);
  }
}

export async function updateSessionHandler(req: Request, res: Response): Promise<void> {
  const userId = requireUser(req, res);
  if (!userId) {
    return;
  }

  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  const id = req.params.id;
  if (typeof id !== "string" || id.length === 0) {
    res.status(400).json({ error: "Session ID is required" });
    return;
  }

  const updated = await updateOne(userId, id, parsed.data);
  res.json(updated);
}

export async function cloneSessionHandler(req: Request, res: Response): Promise<void> {
  const userId = requireUser(req, res);
  if (!userId) {
    return;
  }

  getIdempotencyKey(req);
  const parsed = cloneSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  const handled = await handleIdempotentRequest(
    req,
    res,
    userId,
    { source_id: readRouteParam(req.params.id, "id"), ...parsed.data },
    async () => {
      const body = await cloneOne(userId, readRouteParam(req.params.id, "id"), parsed.data);
      return { status: 201, body };
    },
  );

  if (!handled) {
    const body = await cloneOne(userId, readRouteParam(req.params.id, "id"), parsed.data);
    res.status(201).json(body);
  }
}

export async function applyRecurrenceHandler(req: Request, res: Response): Promise<void> {
  const userId = requireUser(req, res);
  if (!userId) {
    return;
  }

  getIdempotencyKey(req);
  const parsed = recurrenceSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  const handled = await handleIdempotentRequest(
    req,
    res,
    userId,
    { source_id: readRouteParam(req.params.id, "id"), ...parsed.data },
    async () => {
      const sessions = await applyRecurrence(
        userId,
        readRouteParam(req.params.id, "id"),
        parsed.data,
      );
      return { status: 201, body: { sessions } };
    },
  );

  if (!handled) {
    const sessions = await applyRecurrence(
      userId,
      readRouteParam(req.params.id, "id"),
      parsed.data,
    );
    res.status(201).json({ sessions });
  }
}

export async function deleteSessionHandler(req: Request, res: Response): Promise<void> {
  const userId = requireUser(req, res);
  if (!userId) {
    return;
  }

  const id = readRouteParam(req.params.id, "id");
  await cancelOne(userId, id);
  res.status(204).send();
}

export async function reopenSessionHandler(req: Request, res: Response): Promise<void> {
  const userId = requireUser(req, res);
  if (!userId) {
    return;
  }

  const id = req.params.id;
  if (typeof id !== "string" || id.length === 0) {
    res.status(400).json({ error: "Session ID is required" });
    return;
  }

  const reopened = await reopenOne(userId, id);
  res.json(reopened);
}

/** POST /sessions/:id/correct (ADR-073) */
export async function correctSessionHandler(req: Request, res: Response): Promise<void> {
  const userId = requireUserId(req);
  const id = readRouteParam(req.params.id, "id");
  const parsed = CorrectSessionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }
  const correct = () => correctOne(userId, id, parsed.data);
  const handled = await handleIdempotentRequest(
    req,
    res,
    userId,
    { session_id: id, ...parsed.data },
    async () => ({ status: 200, body: await correct() }),
  );
  if (!handled) {
    res.json(await correct());
  }
}

export async function getSessionEstimateHandler(req: Request, res: Response): Promise<void> {
  const userId = requireUser(req, res);
  if (!userId) {
    return;
  }

  const id = readRouteParam(req.params.id, "id");
  const estimate = await getSessionEstimate(userId, id);
  res.json(estimate);
}

export async function getSessionVibeChangesHandler(req: Request, res: Response): Promise<void> {
  const userId = requireUser(req, res);
  if (!userId) {
    return;
  }

  const id = readRouteParam(req.params.id, "id");
  res.json(await getSessionVibeChanges(userId, id));
}

// --- Workout intake (ADR-045) -------------------------------------------------

export async function addIntakeEntryHandler(req: Request, res: Response): Promise<void> {
  const userId = requireUser(req, res);
  if (!userId) {
    return;
  }
  const parsed = intakeEntrySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }
  res
    .status(201)
    .json(await addIntakeEntry(userId, readRouteParam(req.params.id, "id"), parsed.data));
}

export async function deleteIntakeEntryHandler(req: Request, res: Response): Promise<void> {
  const userId = requireUser(req, res);
  if (!userId) {
    return;
  }
  res.json(
    await deleteIntakeEntry(
      userId,
      readRouteParam(req.params.id, "id"),
      readRouteParam(req.params.entryId, "entryId"),
    ),
  );
}

// --- Workout photo (ADR-044) -------------------------------------------------

export async function uploadSessionPhotoHandler(req: Request, res: Response): Promise<void> {
  const userId = requireUser(req, res);
  if (!userId) {
    return;
  }
  const id = readRouteParam(req.params.id, "id");
  res.status(201).json(await saveSessionPhoto(userId, id, req.file));
}

export async function getSessionPhotoHandler(req: Request, res: Response): Promise<void> {
  const userId = requireUser(req, res);
  if (!userId) {
    return;
  }
  const photo = await readSessionPhoto(
    userId,
    readRouteParam(req.params.id, "id"),
    readRouteParam(req.params.photoId, "photoId"),
  );
  res.set("Content-Type", photo.mimeType);
  res.set("Cache-Control", SESSION_PHOTO_CACHE_CONTROL);
  res.send(photo.buffer);
}

export async function deleteSessionPhotoHandler(req: Request, res: Response): Promise<void> {
  const userId = requireUser(req, res);
  if (!userId) {
    return;
  }
  await deleteSessionPhoto(userId, readRouteParam(req.params.id, "id"));
  res.status(204).send();
}

// --- Live workout execution (ADR-043) ---------------------------------------

const recordSetSchema = z
  .object({
    status: z.enum(["completed", "skipped"]),
    ...setMetricFields,
    heart_rate_bpm: heartRateSchema,
    notes: setNoteSchema,
    at_work_end: z.boolean().optional(),
  })
  .strict();

const addSetSchema = z.object({ planned: plannedSetValuesSchema.nullable().optional() }).strict();

const addExerciseSchema = z
  .object({
    exercise_id: z.string().uuid(),
    position: z.enum(ADDED_EXERCISE_POSITIONS).default("end"),
  })
  .strict();

/** Request schemas checked against the OpenAPI spec (tests/backend/contract). */
export const RecordSetSchema = recordSetSchema;
export const AddSetSchema = addSetSchema;
export const AddExerciseSchema = addExerciseSchema;

async function executionCommand<T>(
  req: Request,
  res: Response,
  schema: z.ZodType<T> | null,
  command: (userId: string, sessionId: string, body: T) => Promise<unknown>,
  options: { idempotent?: boolean; status?: number } = {},
): Promise<void> {
  const userId = requireUser(req, res);
  if (!userId) {
    return;
  }
  const parsed = schema
    ? schema.safeParse(req.body ?? {})
    : { success: true as const, data: {} as T };
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }
  const sessionId = readRouteParam(req.params.id, "id");
  const status = options.status ?? 200;
  if (options.idempotent) {
    getIdempotencyKey(req);
    const handled = await handleIdempotentRequest(req, res, userId, parsed.data, async () => ({
      status,
      body: await command(userId, sessionId, parsed.data),
    }));
    if (handled) {
      return;
    }
  }
  res.status(status).json(await command(userId, sessionId, parsed.data));
}

export const pauseSessionHandler = (req: Request, res: Response) =>
  executionCommand(req, res, null, (userId, sessionId) => pauseSession(userId, sessionId));

export const resumeSessionHandler = (req: Request, res: Response) =>
  executionCommand(req, res, null, (userId, sessionId) => resumeSession(userId, sessionId));

export const restartSetTimerHandler = (req: Request, res: Response) =>
  executionCommand(req, res, null, (userId, sessionId) => restartSetTimer(userId, sessionId));

export const recordSetHandler = (req: Request, res: Response) =>
  executionCommand(req, res, recordSetSchema, (userId, sessionId, body) =>
    recordSet(userId, sessionId, readRouteParam(req.params.setId, "setId"), body),
  );

export const addSetHandler = (req: Request, res: Response) =>
  executionCommand(
    req,
    res,
    addSetSchema,
    (userId, sessionId, body) =>
      addSet(userId, sessionId, readRouteParam(req.params.exerciseId, "exerciseId"), body),
    { idempotent: true, status: 201 },
  );

export const addExerciseHandler = (req: Request, res: Response) =>
  executionCommand(
    req,
    res,
    addExerciseSchema,
    (userId, sessionId, body) => addExercise(userId, sessionId, body),
    { idempotent: true, status: 201 },
  );

export const skipExerciseHandler = (req: Request, res: Response) =>
  executionCommand(req, res, null, (userId, sessionId) =>
    skipExercise(userId, sessionId, readRouteParam(req.params.exerciseId, "exerciseId")),
  );
