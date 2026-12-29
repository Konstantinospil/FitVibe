import type { WorkoutDetail } from "../workouts/workouts.types.js";

/** An open link as its owner sees it. */
export interface ShareLink {
  id: string;
  /** The secret part of the link; only the owner gets it. */
  token: string;
  createdAt: string;
  session: { id: string; title: string | null; completedAt: string | null };
}

export interface ShareLinkList {
  data: ShareLink[];
  total: number;
  limit: number;
  offset: number;
}

/**
 * A workout opened through a link. As in the Library, it shows what was planned
 * and never what its owner did (ADR-052).
 */
export interface SharedWorkout extends Pick<WorkoutDetail, "exercises" | "blocks"> {
  title: string | null;
  completedAt: string | null;
  owner: { username: string; displayName: string };
  isOwner: boolean;
}
