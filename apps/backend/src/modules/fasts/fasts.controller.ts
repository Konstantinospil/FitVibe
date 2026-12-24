import type { Request, Response } from "express";
import { z, type ZodTypeAny } from "zod";
import { HttpError, requireUserId } from "../../utils/http.js";
import {
  fastsInRangeSchema,
  listFastsSchema,
  startFastSchema,
  updateFastSchema,
} from "./fasts.schemas.js";
import * as service from "./fasts.service.js";

function parse<S extends ZodTypeAny>(schema: S, value: unknown): z.infer<S> {
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    throw new HttpError(400, "FAST_INVALID", "FAST_INVALID", parsed.error.flatten());
  }
  return parsed.data as z.infer<S>;
}

const readId = (req: Request) => parse(z.string().uuid(), req.params.id);

export async function startFastHandler(req: Request, res: Response): Promise<void> {
  const userId = requireUserId(req);
  const { startedAt } = parse(startFastSchema, req.body ?? {});
  res.status(201).json({ fast: await service.startFast(userId, startedAt) });
}

export async function updateFastHandler(req: Request, res: Response): Promise<void> {
  const userId = requireUserId(req);
  const times = parse(updateFastSchema, req.body ?? {});
  res.json({ fast: await service.correctFast(userId, readId(req), times) });
}

export async function endFastHandler(req: Request, res: Response): Promise<void> {
  const userId = requireUserId(req);
  res.json({ fast: await service.endFast(userId, readId(req)) });
}

export async function deleteFastHandler(req: Request, res: Response): Promise<void> {
  const userId = requireUserId(req);
  await service.removeFast(userId, readId(req));
  res.status(204).send();
}

export async function getRunningFastHandler(req: Request, res: Response): Promise<void> {
  res.json({ fast: await service.getRunningFast(requireUserId(req)) });
}

export async function listFastsHandler(req: Request, res: Response): Promise<void> {
  const userId = requireUserId(req);
  res.json(await service.listFasts(userId, parse(listFastsSchema, req.query)));
}

export async function listFastsInRangeHandler(req: Request, res: Response): Promise<void> {
  const userId = requireUserId(req);
  const { from, to } = parse(fastsInRangeSchema, req.query);
  res.json({ fasts: await service.fastsInRange(userId, from, to) });
}
