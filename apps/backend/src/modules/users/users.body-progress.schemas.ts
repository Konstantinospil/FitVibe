import { z } from "zod";
import { isoDaySchema } from "../../utils/days.js";
import { pageQueryFields } from "../../utils/page-query.js";

/** Progress photos per page: the default, and the most one request returns. */
export const PROGRESS_PHOTO_PAGE_LIMITS = { defaultLimit: 20, maxLimit: 100 } as const;

export const listProgressPhotosSchema = z
  .object({ day: isoDaySchema.optional(), ...pageQueryFields(PROGRESS_PHOTO_PAGE_LIMITS) })
  .strict();

/** The form fields next to the image. */
export const uploadProgressPhotoSchema = z.object({ takenOn: isoDaySchema }).strict();

export const progressPhotoIdSchema = z.string().uuid();

export type ProgressPhotoPage = z.infer<typeof listProgressPhotosSchema>;
