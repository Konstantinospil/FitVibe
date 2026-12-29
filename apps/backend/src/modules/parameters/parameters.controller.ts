import type { Request, Response } from "express";
import { HttpError, readRouteParam } from "../../utils/http.js";
import {
  cancelParameterChange,
  changeParameters,
  getParameterOverview,
} from "./parameters.service.js";

function actorOf(req: Request) {
  if (!req.user?.sub) {
    throw new HttpError(401, "UNAUTHENTICATED", "UNAUTHENTICATED");
  }
  const { totpCode } = req.body as { totpCode: string };
  return { userId: req.user.sub, totpCode, requestId: req.requestId ?? null };
}

export async function getParameterOverviewHandler(_req: Request, res: Response): Promise<void> {
  res.json(await getParameterOverview());
}

export async function changeParametersHandler(req: Request, res: Response): Promise<void> {
  const body = req.body as Parameters<typeof changeParameters>[0];
  res.status(201).json(await changeParameters(body, actorOf(req)));
}

export async function cancelParameterChangeHandler(req: Request, res: Response): Promise<void> {
  await cancelParameterChange(readRouteParam(req.params.changeId, "changeId"), actorOf(req));
  res.status(204).send();
}
