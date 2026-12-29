import type { Request, Response } from "express";
import type { ZodType } from "zod";
import { HttpError, requireUserId } from "../../utils/http.js";
import {
  listProgressPhotosSchema,
  progressPhotoIdSchema,
  uploadProgressPhotoSchema,
} from "./users.body-progress.schemas.js";
import * as service from "./users.body-progress.service.js";

/** Body photos never stay in a browser's cache, where the next person could find them. */
const PROGRESS_PHOTO_CACHE_CONTROL = "private, no-store";

function parse<T>(schema: ZodType<T>, value: unknown): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    throw new HttpError(
      400,
      "E.PROGRESS_PHOTO.INVALID",
      "PROGRESS_PHOTO_INVALID",
      parsed.error.flatten(),
    );
  }
  return parsed.data;
}

/** GET /users/me/body-progress/photos */
export async function listProgressPhotosHandler(req: Request, res: Response): Promise<void> {
  res.json(
    await service.listPhotos(requireUserId(req), parse(listProgressPhotosSchema, req.query)),
  );
}

/** POST /users/me/body-progress/photos: multipart with `takenOn` and the image as `photo`. */
export async function uploadProgressPhotoHandler(req: Request, res: Response): Promise<void> {
  const userId = requireUserId(req);
  const { takenOn } = parse(uploadProgressPhotoSchema, req.body ?? {});
  res.status(201).json(await service.addPhoto(userId, takenOn, req.file));
}

/** GET /users/me/body-progress/photos/:id */
export async function getProgressPhotoHandler(req: Request, res: Response): Promise<void> {
  const photo = await service.readPhoto(
    requireUserId(req),
    parse(progressPhotoIdSchema, req.params.id),
  );
  res.set("Content-Type", photo.mimeType);
  res.set("Cache-Control", PROGRESS_PHOTO_CACHE_CONTROL);
  res.send(photo.buffer);
}

/** DELETE /users/me/body-progress/photos/:id */
export async function deleteProgressPhotoHandler(req: Request, res: Response): Promise<void> {
  await service.removePhoto(requireUserId(req), parse(progressPhotoIdSchema, req.params.id));
  res.status(204).send();
}
