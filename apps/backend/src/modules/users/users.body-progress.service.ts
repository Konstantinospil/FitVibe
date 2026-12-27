import { randomUUID } from "node:crypto";
import { logger } from "../../config/logger.js";
import {
  PHOTO_RENDITION,
  prepareImage,
  type UploadedImageFile,
} from "../../services/imageUpload.service.js";
import {
  readStorageObject,
  removeStorageObjects,
  saveUserProgressPhotoFile,
} from "../../services/mediaStorage.service.js";
import { latestDayOnEarth } from "../../utils/days.js";
import { HttpError } from "../../utils/http.js";
import { insertAudit } from "../common/audit.util.js";
import { assertTrackingConsent, withTrackingConsent } from "../consent/tracking-consent.service.js";
import { withAthleteLocked } from "../fasts/fasts.repository.js";
import * as repo from "./users.body-progress.repository.js";
import type { ProgressPhotoPage } from "./users.body-progress.schemas.js";

/**
 * Progress photos (ADR-071): only for their owner, each for one day. Adding one
 * needs the consent to daily tracking (ADR-068); seeing, exporting and deleting
 * them never does. The image goes through the shared upload pipeline.
 */
export interface ProgressPhoto {
  id: string;
  fileUrl: string;
  takenOn: string;
  createdAt: string;
}

const photoUrl = (id: string) => `/api/v1/users/me/body-progress/photos/${id}`;

const toPhoto = (row: repo.ProgressPhotoRow): ProgressPhoto => ({
  id: row.id,
  fileUrl: photoUrl(row.id),
  takenOn: row.taken_on,
  createdAt: row.created_at.toISOString(),
});

const notFound = () => new HttpError(404, "E.PROGRESS_PHOTO.NOT_FOUND", "PROGRESS_PHOTO_NOT_FOUND");

const audit = (userId: string, action: string, id: string) =>
  insertAudit({
    actorUserId: userId,
    entityType: "body_progress",
    action,
    entityId: id,
  });

export async function listPhotos(
  userId: string,
  page: ProgressPhotoPage,
): Promise<{ photos: ProgressPhoto[]; total: number; limit: number; offset: number }> {
  const { rows, total } = await repo.listProgressPhotos(userId, page);
  return { photos: rows.map(toPhoto), total, limit: page.limit, offset: page.offset };
}

export async function addPhoto(
  userId: string,
  takenOn: string,
  file: UploadedImageFile | undefined,
): Promise<ProgressPhoto> {
  if (takenOn > latestDayOnEarth()) {
    throw new HttpError(400, "E.PROGRESS_PHOTO.DAY_IN_FUTURE", "PROGRESS_PHOTO_DAY_IN_FUTURE");
  }
  // Checked before the image is processed, and again below while a withdrawal has to wait.
  await assertTrackingConsent(userId);
  const image = await prepareImage(file, PHOTO_RENDITION);
  const stored = await saveUserProgressPhotoFile(userId, image.buffer, image.mimeType);
  const id = randomUUID();

  let row: repo.ProgressPhotoRow | undefined;
  try {
    row = await withTrackingConsent(userId, async (trx) => {
      await repo.insertProgressPhoto(
        {
          id,
          userId,
          storageKey: stored.storageKey,
          fileUrl: photoUrl(id),
          mimeType: image.mimeType,
          bytes: stored.bytes,
          takenOn,
        },
        trx,
      );
      return repo.findProgressPhoto(userId, id, trx);
    });
  } catch (error) {
    // The file was written first; never leave it behind without its record.
    await removeStorageObjects([stored.storageKey]);
    throw error;
  }
  if (!row) {
    throw notFound();
  }
  await audit(userId, "photo_uploaded", id);
  return toPhoto(row);
}

/** The image, for its owner only; anyone else gets the same 404 as for nothing. */
export async function readPhoto(
  userId: string,
  id: string,
): Promise<{ buffer: Buffer; mimeType: string }> {
  const row = await repo.findProgressPhoto(userId, id);
  if (!row) {
    throw notFound();
  }
  try {
    return { buffer: await readStorageObject(row.storage_key), mimeType: row.mime_type };
  } catch (error) {
    logger.error({ err: error, photoId: id }, "[progress-photo] read failed");
    throw notFound();
  }
}

/** Deletes the image and its record together: if the file can't go, the photo stays listed. */
export async function removePhoto(userId: string, id: string): Promise<void> {
  await withAthleteLocked(userId, async (trx) => {
    const row = await repo.findProgressPhoto(userId, id, trx);
    if (!row) {
      throw notFound();
    }
    await repo.deleteProgressPhoto(userId, id, trx);
    await removeStorageObjects([row.storage_key]);
  });
  await audit(userId, "photo_deleted", id);
}
