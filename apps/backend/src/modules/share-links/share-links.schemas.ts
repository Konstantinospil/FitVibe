import { z } from "zod";
import { pageQueryFields } from "../../utils/page-query.js";

/** Links per page when the client doesn't ask for a number. */
export const SHARE_LINK_PAGE_DEFAULT_LIMIT = 20;
/** Most links one request returns. */
export const SHARE_LINK_PAGE_MAX_LIMIT = 100;

export const createShareLinkSchema = z.object({ session_id: z.string().uuid() }).strict();

export const shareLinkIdSchema = z.string().uuid();

export const listShareLinksSchema = z
  .object({
    ...pageQueryFields({
      defaultLimit: SHARE_LINK_PAGE_DEFAULT_LIMIT,
      maxLimit: SHARE_LINK_PAGE_MAX_LIMIT,
    }),
  })
  .strict();
