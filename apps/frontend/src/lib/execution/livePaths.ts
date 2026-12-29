/**
 * Where a live workout is found. Kept apart from the rules beside it: pages
 * that only start or link to a workout must not load those, and the set fields they
 * use, with their first load.
 */

/** Continues the workout in progress, or starts one without a plan (ADR-069). */
export const START_WORKOUT_PATH = "/start";

export const liveWorkoutPath = (sessionId: string) => `${START_WORKOUT_PATH}/${sessionId}`;

export const liveSessionQueryKey = (sessionId: string) => ["live-session", sessionId] as const;
