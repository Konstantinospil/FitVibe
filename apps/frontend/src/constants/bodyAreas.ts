/** Muscle groups of the exercise catalogue, in the order that breaks ties; the server uses the same. */
export const BODY_AREAS = [
  "chest",
  "back",
  "shoulders",
  "arms",
  "core",
  "legs",
  "full_body",
] as const;
export type BodyArea = (typeof BODY_AREAS)[number];

export const isBodyArea = (value: string): value is BodyArea =>
  (BODY_AREAS as readonly string[]).includes(value);

/** Text key of an area's name. */
export const bodyAreaNameKey = (area: string) => `calendarSurface.marks.areas.${area}.name`;
