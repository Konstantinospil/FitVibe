import type { Request, Response } from "express";
import { readRouteParam, requireUser } from "../../utils/http.js";
import { getIdempotencyKey, handleIdempotentRequest } from "../common/idempotency.helpers.js";
import {
  listWorkoutsSchema,
  planWorkoutSchema,
  saveWorkoutSchema,
  updateWorkoutSchema,
} from "./workouts.schemas.js";
import {
  getWorkout,
  listWorkouts,
  planWorkout,
  removeWorkout,
  renameOrShareWorkout,
  saveWorkout,
} from "./workouts.service.js";

const STATUS_OK = 200;
const STATUS_CREATED = 201;

/** POST /workouts: 201 with a new workout, 200 with the one already saved from the session. */
export async function saveWorkoutHandler(req: Request, res: Response): Promise<void> {
  const userId = requireUser(req, res);
  if (!userId) {
    return;
  }

  getIdempotencyKey(req);
  const parsed = saveWorkoutSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  const run = async () => {
    const { workout, created } = await saveWorkout(userId, parsed.data);
    return { status: created ? STATUS_CREATED : STATUS_OK, body: workout };
  };
  const handled = await handleIdempotentRequest(req, res, userId, parsed.data, run);
  if (!handled) {
    const { status, body } = await run();
    res.status(status).json(body);
  }
}

export async function listWorkoutsHandler(req: Request, res: Response): Promise<void> {
  const userId = requireUser(req, res);
  if (!userId) {
    return;
  }

  const parsed = listWorkoutsSchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  const { scope, limit, offset } = parsed.data;
  res.json(await listWorkouts(userId, scope, limit, offset));
}

export async function getWorkoutHandler(req: Request, res: Response): Promise<void> {
  const userId = requireUser(req, res);
  if (!userId) {
    return;
  }

  res.json(await getWorkout(userId, readRouteParam(req.params.id, "id")));
}

export async function updateWorkoutHandler(req: Request, res: Response): Promise<void> {
  const userId = requireUser(req, res);
  if (!userId) {
    return;
  }

  const parsed = updateWorkoutSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  res.json(await renameOrShareWorkout(userId, readRouteParam(req.params.id, "id"), parsed.data));
}

export async function deleteWorkoutHandler(req: Request, res: Response): Promise<void> {
  const userId = requireUser(req, res);
  if (!userId) {
    return;
  }

  await removeWorkout(userId, readRouteParam(req.params.id, "id"));
  res.status(204).send();
}

/** POST /workouts/:id/plan: plans the workout as a new session (201). */
export async function planWorkoutHandler(req: Request, res: Response): Promise<void> {
  const userId = requireUser(req, res);
  if (!userId) {
    return;
  }

  getIdempotencyKey(req);
  const parsed = planWorkoutSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  const id = readRouteParam(req.params.id, "id");
  const run = async () => ({
    status: STATUS_CREATED,
    body: await planWorkout(userId, id, parsed.data.planned_at),
  });
  const handled = await handleIdempotentRequest(
    req,
    res,
    userId,
    { workout_id: id, ...parsed.data },
    run,
  );
  if (!handled) {
    const { status, body } = await run();
    res.status(status).json(body);
  }
}
