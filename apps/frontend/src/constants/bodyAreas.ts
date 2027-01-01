import type { BodyPart } from "@fitvibe/contracts";
import { BODY_PARTS } from "@fitvibe/ui";

/** Body parts an exercise trains, in the order that breaks ties. */
export const BODY_AREAS = BODY_PARTS;
export type BodyArea = BodyPart;

/** Text key of an area's name. */
export const bodyAreaNameKey = (area: string) => `calendarSurface.marks.areas.${area}.name`;
