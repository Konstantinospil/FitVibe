import type { Request, Response } from "express";
import { readRouteParam, requireUserId } from "../../utils/http.js";
import { getIdempotencyKey, handleIdempotentRequest } from "../common/idempotency.helpers.js";
import { listWorkoutsSchema } from "../workouts/workouts.schemas.js";
import { createProgramSchema, updateProgramSchema } from "./programs.schemas.js";
import {
  createProgram,
  editProgram,
  getProgram,
  getProgramWorkout,
  listPrograms,
  removeProgram,
} from "./programs.service.js";

const STATUS_CREATED = 201;
const STATUS_NO_CONTENT = 204;

/** POST /programs: 201 with the new private program. */
export async function createProgramHandler(req: Request, res: Response): Promise<void> {
  const userId = requireUserId(req);
  getIdempotencyKey(req);
  const parsed = createProgramSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  const run = async () => ({
    status: STATUS_CREATED,
    body: await createProgram(userId, parsed.data),
  });
  const handled = await handleIdempotentRequest(req, res, userId, parsed.data, run);
  if (!handled) {
    const { status, body } = await run();
    res.status(status).json(body);
  }
}

/** GET /programs: the same scopes and paging as the workouts of the Library. */
export async function listProgramsHandler(req: Request, res: Response): Promise<void> {
  const userId = requireUserId(req);
  const parsed = listWorkoutsSchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  const { scope, limit, offset } = parsed.data;
  res.json(await listPrograms(userId, scope, limit, offset));
}

export async function getProgramHandler(req: Request, res: Response): Promise<void> {
  res.json(await getProgram(requireUserId(req), readRouteParam(req.params.id, "id")));
}

export async function getProgramWorkoutHandler(req: Request, res: Response): Promise<void> {
  res.json(
    await getProgramWorkout(
      requireUserId(req),
      readRouteParam(req.params.id, "id"),
      readRouteParam(req.params.workoutId, "workoutId"),
    ),
  );
}

export async function updateProgramHandler(req: Request, res: Response): Promise<void> {
  const userId = requireUserId(req);
  const parsed = updateProgramSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  res.json(await editProgram(userId, readRouteParam(req.params.id, "id"), parsed.data));
}

export async function deleteProgramHandler(req: Request, res: Response): Promise<void> {
  await removeProgram(requireUserId(req), readRouteParam(req.params.id, "id"));
  res.status(STATUS_NO_CONTENT).send();
}
