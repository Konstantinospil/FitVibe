import type { Request, Response } from "express";
import { z } from "zod";
import { HttpError, requireUser, requireUserId } from "../../utils/http.js";
import { timeRangeSchema } from "../../utils/days.js";
import { validTimeZone } from "../plans/plans.activation.schedule.js";
import { importWeights } from "./weight-import.service.js";
import { TIME_ZONE_MAX_LENGTH, WEIGHT_IMPORT_LIMITS } from "./weight-import.parser.js";
import {
  addMeasurementValue,
  createMeasurementAttribute,
  listMeasurementAttributesForUser,
  listMeasurementHistory,
  listMeasurementsInRange,
  updateMeasurementVisibility,
} from "./measurements.service.js";

const listQuerySchema = z.object({
  q: z.string().optional(),
  lang: z.string().min(2).max(10).optional(),
  // The newest values up to this moment instead of today (the Journal's earlier days).
  asOf: z.string().datetime({ offset: true }).optional(),
  includeHidden: z
    .string()
    .transform((value) => value === "true")
    .optional(),
});

export const createAttributeSchema = z.object({
  key: z.string().min(1).max(80).optional(),
  label: z.string().min(1).max(120),
  description: z.string().max(240).optional(),
  unitType: z.enum(["length", "weight", "volume", "ratio", "count", "time", "power", "percentage"]),
  granularity: z.string().min(1).max(32),
  measurementSystem: z.enum(["metric", "imperial"]),
  minValue: z.number().optional(),
  maxValue: z.number().optional(),
  derivedFromAId: z.string().uuid().optional(),
  derivedFromBId: z.string().uuid().optional(),
  derivedOperator: z.enum(["ratio"]).optional(),
});

export const valueSchema = z.object({
  valueNumber: z.number(),
  measuredAt: z.string().datetime({ offset: true }).optional(),
});

export const weightImportSchema = z
  .object({
    content: z.string().max(WEIGHT_IMPORT_LIMITS.maxCharacters),
    unit: z.enum(["kg", "lb"]),
    timeZone: z.string().max(TIME_ZONE_MAX_LENGTH).refine(validTimeZone, "Unknown time zone"),
  })
  .strict();

/** Values returned by a history request. */
export const MEASUREMENT_HISTORY_LIMITS = { default: 10, max: 100 } as const;

const attributeParamsSchema = z.object({ attributeId: z.string().uuid() });

const historyQuerySchema = z.object({
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(MEASUREMENT_HISTORY_LIMITS.max)
    .default(MEASUREMENT_HISTORY_LIMITS.default),
});

export const visibilitySchema = z.object({
  isVisible: z.boolean(),
});

/** The definition's ID from the path, or a 400 response when it is malformed. */
function parseAttributeId(req: Request, res: Response): string | null {
  const parsed = attributeParamsSchema.safeParse(req.params);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return null;
  }
  return parsed.data.attributeId;
}

async function listAttributes(category: "bio" | "perf", req: Request, res: Response) {
  const userId = req.user?.sub;
  if (!userId) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const parsed = listQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  const attributes = await listMeasurementAttributesForUser(category, userId, {
    q: parsed.data.q,
    lang: parsed.data.lang,
    asOf: parsed.data.asOf,
    includeHidden: parsed.data.includeHidden,
  });
  res.json({ attributes });
}

async function createAttribute(category: "bio" | "perf", req: Request, res: Response) {
  const userId = req.user?.sub;
  if (!userId) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  const parsed = createAttributeSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  const attribute = await createMeasurementAttribute(category, userId, {
    key: parsed.data.key,
    label: parsed.data.label,
    description: parsed.data.description ?? null,
    unitType: parsed.data.unitType,
    granularity: parsed.data.granularity,
    measurementSystem: parsed.data.measurementSystem,
    minValue: parsed.data.minValue,
    maxValue: parsed.data.maxValue,
    derivedFromAId: parsed.data.derivedFromAId,
    derivedFromBId: parsed.data.derivedFromBId,
    derivedOperator: parsed.data.derivedOperator,
  });
  res.status(201).json({ attribute });
}

async function addValue(category: "bio" | "perf", req: Request, res: Response) {
  const userId = req.user?.sub;
  if (!userId) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const attributeId = parseAttributeId(req, res);
  if (!attributeId) {
    return;
  }
  const parsed = valueSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  const latestValue = await addMeasurementValue(
    category,
    userId,
    attributeId,
    parsed.data.valueNumber,
    parsed.data.measuredAt,
  );
  res.status(201).json({ latestValue });
}

async function listValues(category: "bio" | "perf", req: Request, res: Response) {
  const userId = requireUser(req, res);
  if (!userId) {
    return;
  }
  const attributeId = parseAttributeId(req, res);
  if (!attributeId) {
    return;
  }
  const parsed = historyQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }
  const { limit } = parsed.data;
  res.json({ values: await listMeasurementHistory(category, userId, attributeId, limit) });
}

async function updateVisibility(category: "bio" | "perf", req: Request, res: Response) {
  const userId = req.user?.sub;
  if (!userId) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const attributeId = parseAttributeId(req, res);
  if (!attributeId) {
    return;
  }
  const parsed = visibilitySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  await updateMeasurementVisibility(category, userId, attributeId, parsed.data.isVisible);
  res.status(204).send();
}

export async function listBioAttributes(req: Request, res: Response): Promise<void> {
  await listAttributes("bio", req, res);
}

export async function listPerfAttributes(req: Request, res: Response): Promise<void> {
  await listAttributes("perf", req, res);
}

export async function createBioAttribute(req: Request, res: Response): Promise<void> {
  await createAttribute("bio", req, res);
}

export async function createPerfAttribute(req: Request, res: Response): Promise<void> {
  await createAttribute("perf", req, res);
}

export async function addBioValue(req: Request, res: Response): Promise<void> {
  await addValue("bio", req, res);
}

export async function addPerfValue(req: Request, res: Response): Promise<void> {
  await addValue("perf", req, res);
}

export async function updateBioVisibility(req: Request, res: Response): Promise<void> {
  await updateVisibility("bio", req, res);
}

export async function updatePerfVisibility(req: Request, res: Response): Promise<void> {
  await updateVisibility("perf", req, res);
}

export async function listBioValues(req: Request, res: Response): Promise<void> {
  await listValues("bio", req, res);
}

export async function listPerfValues(req: Request, res: Response): Promise<void> {
  await listValues("perf", req, res);
}

/** GET /measurements/values?from&to: everything recorded in the range. */
export async function listValuesInRange(req: Request, res: Response): Promise<void> {
  const userId = requireUserId(req);
  const range = timeRangeSchema.safeParse(req.query);
  if (!range.success) {
    throw new HttpError(400, "INVALID_RANGE", "INVALID_RANGE", range.error.flatten());
  }
  const lang = typeof req.query.lang === "string" ? req.query.lang : undefined;
  res.json({ values: await listMeasurementsInRange(userId, range.data, lang) });
}

const weightImportHandler =
  (save: boolean) =>
  async (req: Request, res: Response): Promise<void> => {
    const userId = requireUserId(req);
    const input = weightImportSchema.safeParse(req.body ?? {});
    if (!input.success) {
      throw new HttpError(
        400,
        "WEIGHT_IMPORT_INVALID",
        "WEIGHT_IMPORT_INVALID",
        input.error.flatten(),
      );
    }
    res.json(await importWeights(userId, input.data, save));
  };

/** POST /measurements/weight-import/preview: checks the file and saves nothing. */
export const previewWeightImport = weightImportHandler(false);

/** POST /measurements/weight-import: checks the file again and records its valid rows. */
export const runWeightImport = weightImportHandler(true);
