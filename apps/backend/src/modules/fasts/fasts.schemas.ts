import { z } from "zod";
import { timeRangeSchema } from "../../utils/days.js";

/** After this long a running fast gets its one reminder (ADR-065). */
export const FAST_REMINDER_HOURS = 24;

export const FAST_LIST_LIMITS = { default: 10, max: 50 } as const;

const instant = z.string().datetime({ offset: true });

/** Without a start the fast starts now, by the server's clock. */
export const startFastSchema = z.object({ startedAt: instant.optional() }).strict();

export const updateFastSchema = z
  .object({ startedAt: instant.optional(), endedAt: instant.optional() })
  .strict()
  .refine(
    (value) => value.startedAt !== undefined || value.endedAt !== undefined,
    "Provide a start or an end",
  );

/** Finished fasts, page by page. */
export const listFastsSchema = z.object({
  limit: z.coerce.number().int().min(1).max(FAST_LIST_LIMITS.max).default(FAST_LIST_LIMITS.default),
  offset: z.coerce.number().int().min(0).default(0),
});

/** Every fast that touches a range, for the calendar. */
export const fastsInRangeSchema = timeRangeSchema;
