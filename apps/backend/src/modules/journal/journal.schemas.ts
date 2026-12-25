import { z } from "zod";

/** Every Journal scale runs from 1 to 5; the labels are part of FR-018. */
export const JOURNAL_SCALE = { min: 1, max: 5 } as const;

const scaleSchema = z
  .number()
  .int()
  .min(JOURNAL_SCALE.min)
  .max(JOURNAL_SCALE.max)
  .nullable()
  .default(null);

/** The whole entry; a value left out or null is not recorded. */
export const saveJournalEntrySchema = z
  .object({ mood: scaleSchema, stress: scaleSchema, sleepQuality: scaleSchema })
  .strict()
  .refine(
    (entry) => Object.values(entry).some((value) => value !== null),
    "Record at least one value",
  );

export type JournalValues = z.infer<typeof saveJournalEntrySchema>;
export type JournalEntry = JournalValues & { date: string };
