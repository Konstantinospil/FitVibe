import { z } from "zod";

export interface PageQuery {
  limit: number;
  offset: number;
}

/** `?limit=&offset=` of a paged list, with the list's own default and maximum. */
export const pageQueryFields = (limits: { defaultLimit: number; maxLimit: number }) => ({
  limit: z.coerce.number().int().min(1).max(limits.maxLimit).default(limits.defaultLimit),
  offset: z.coerce.number().int().min(0).default(0),
});
