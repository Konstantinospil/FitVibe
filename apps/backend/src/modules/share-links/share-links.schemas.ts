import { z } from "zod";

/** Links per page when the client doesn't ask for a number. */
export const SHARE_LINK_PAGE_DEFAULT_LIMIT = 20;
/** Most links one request returns. */
export const SHARE_LINK_PAGE_MAX_LIMIT = 100;

export const createShareLinkSchema = z.object({ session_id: z.string().uuid() }).strict();

export const shareLinkIdSchema = z.string().uuid();

export const listShareLinksSchema = z
  .object({
    limit: z.coerce
      .number()
      .int()
      .min(1)
      .max(SHARE_LINK_PAGE_MAX_LIMIT)
      .default(SHARE_LINK_PAGE_DEFAULT_LIMIT),
    offset: z.coerce.number().int().min(0).default(0),
  })
  .strict();
