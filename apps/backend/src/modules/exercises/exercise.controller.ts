import type { Request, Response } from "express";
import { readRouteParam } from "../../utils/http.js";
import { z } from "zod";
import { getAll, getOne, createOne, updateOne, archiveOne } from "./exercise.service.js";
import {
  BODY_PARTS,
  DISTANCE_PROFILES,
  EQUIPMENT,
  EXERCISE_MEASURES,
  EXERCISE_VIBES,
  type ExerciseQuery,
} from "./exercise.types.js";
import type { JwtPayload } from "../auth/auth.types.js";
import { roleSatisfies } from "../common/rbac.middleware.js";
import { handleIdempotentRequest } from "../common/idempotency.helpers.js";

const NAME_MAX = 120;
const DESCRIPTION_MAX = 2000;

const nameSchema = z.string().trim().min(1).max(NAME_MAX);
const descriptionSchema = z.string().trim().max(DESCRIPTION_MAX).nullable().optional();

const optionalFields = {
  second_vibe: z.enum(EXERCISE_VIBES).nullable().optional(),
  main_body_part: z.enum(BODY_PARTS).nullable().optional(),
  auxiliary_body_part: z.enum(BODY_PARTS).nullable().optional(),
  equipment: z.array(z.enum(EQUIPMENT)).max(EQUIPMENT.length).optional(),
  is_public: z.boolean().optional(),
  description_en: descriptionSchema,
  description_de: descriptionSchema,
  distance_profile: z.enum(DISTANCE_PROFILES).nullable().optional(),
};

// Strict: a field of the old definition, such as type_code, is refused and not ignored.
export const createExerciseSchema = z.strictObject({
  name: nameSchema,
  measure: z.enum(EXERCISE_MEASURES),
  main_vibe: z.enum(EXERCISE_VIBES),
  ...optionalFields,
  owner_id: z.string().uuid().nullable().optional(),
});

export const updateExerciseSchema = z
  .strictObject({
    name: nameSchema.optional(),
    measure: z.enum(EXERCISE_MEASURES).optional(),
    main_vibe: z.enum(EXERCISE_VIBES).optional(),
    ...optionalFields,
  })
  .refine((payload) => Object.keys(payload).length > 0, {
    message: "At least one field must be provided",
  });

const querySchema = z.object({
  q: z.string().trim().max(NAME_MAX).optional(),
  measure: z.enum(EXERCISE_MEASURES).optional(),
  vibe: z.enum(EXERCISE_VIBES).optional(),
  body_part: z.enum(BODY_PARTS).optional(),
  equipment: z.enum(EQUIPMENT).optional(),
  include_archived: z.union([z.literal("true"), z.literal("false")]).optional(),
  is_public: z.union([z.literal("true"), z.literal("false")]).optional(),
  owner_id: z.union([z.string().uuid(), z.literal("null"), z.literal("global")]).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).max(10_000).default(0),
});

type AuthenticatedUser = JwtPayload;

function ensureAuthUser(req: Request, res: Response): AuthenticatedUser | null {
  const authUser = req.user;
  if (!authUser) {
    res.status(401).json({ error: "Unauthorized" });
    return null;
  }
  return authUser;
}

export async function listExercisesHandler(req: Request, res: Response): Promise<void> {
  const authUser = ensureAuthUser(req, res);
  if (!authUser) {
    return;
  }
  const userId = authUser.sub;
  const isAdmin = roleSatisfies(authUser.role, "admin");
  const parsed = querySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  const { q, measure, vibe, body_part, equipment, limit, offset } = parsed.data;
  const include_archived = parsed.data.include_archived === "true";
  const is_public =
    parsed.data.is_public === undefined ? undefined : parsed.data.is_public === "true";

  const ownerFilterRaw = parsed.data.owner_id;
  const owner_id =
    ownerFilterRaw === undefined
      ? undefined
      : ownerFilterRaw === "null" || ownerFilterRaw === "global"
        ? null
        : ownerFilterRaw;

  const query: ExerciseQuery = {
    q,
    measure,
    vibe,
    body_part,
    equipment,
    include_archived,
    is_public,
    limit,
    offset,
  };

  if (isAdmin && owner_id !== undefined) {
    query.owner_id = owner_id;
  }

  const data = await getAll(userId, query, isAdmin);
  res.json(data);
}

export async function getExerciseHandler(req: Request, res: Response): Promise<void> {
  const authUser = ensureAuthUser(req, res);
  if (!authUser) {
    return;
  }
  const userId = authUser.sub;
  const isAdmin = roleSatisfies(authUser.role, "admin");
  const id = readRouteParam(req.params.id, "id");
  const data = await getOne(id, userId, isAdmin);
  res.json(data);
}

export async function createExerciseHandler(req: Request, res: Response): Promise<void> {
  const parsed = createExerciseSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }
  const authUser = ensureAuthUser(req, res);
  if (!authUser) {
    return;
  }
  const userId = authUser.sub;
  const isAdmin = roleSatisfies(authUser.role, "admin");

  const handled = await handleIdempotentRequest(req, res, userId, parsed.data, async () => {
    const body = await createOne(userId, parsed.data, isAdmin);
    return { status: 201, body };
  });

  if (!handled) {
    const body = await createOne(userId, parsed.data, isAdmin);
    res.status(201).json(body);
  }
}

export async function updateExerciseHandler(req: Request, res: Response): Promise<void> {
  const parsed = updateExerciseSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }
  const authUser = ensureAuthUser(req, res);
  if (!authUser) {
    return;
  }
  const userId = authUser.sub;
  const isAdmin = roleSatisfies(authUser.role, "admin");
  const id = readRouteParam(req.params.id, "id");

  const handled = await handleIdempotentRequest(req, res, userId, parsed.data, async () => {
    const body = await updateOne(id, userId, parsed.data, isAdmin);
    return { status: 200, body };
  });

  if (!handled) {
    const body = await updateOne(id, userId, parsed.data, isAdmin);
    res.json(body);
  }
}

export async function deleteExerciseHandler(req: Request, res: Response): Promise<void> {
  const authUser = ensureAuthUser(req, res);
  if (!authUser) {
    return;
  }
  const userId = authUser.sub;
  const isAdmin = roleSatisfies(authUser.role, "admin");
  const id = readRouteParam(req.params.id, "id");

  const handled = await handleIdempotentRequest(req, res, userId, { id }, async () => {
    await archiveOne(id, userId, isAdmin);
    return { status: 204, body: null };
  });

  if (!handled) {
    await archiveOne(id, userId, isAdmin);
    res.status(204).send();
  }
}
