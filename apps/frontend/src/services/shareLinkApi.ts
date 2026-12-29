import { apiClient } from "./httpApi";
import type { WorkoutDetail } from "./workoutApi";

/** Links to single workouts, for signed-in athletes (ADR-071). */
const PATH = "/api/v1/share-links";

/** Where the server reads the token from; a path would end up in its logs. */
const TOKEN_HEADER = "X-Share-Token";

export interface ShareLink {
  id: string;
  /** The secret part of the link. */
  token: string;
  createdAt: string;
  session: { id: string; title: string | null; completedAt: string | null };
}

export interface ShareLinkList {
  data: ShareLink[];
  total: number;
}

/** A workout opened through a link: what was planned, never what its owner did. */
export interface LinkedWorkout extends Pick<WorkoutDetail, "exercises" | "blocks"> {
  title: string | null;
  completedAt: string | null;
  owner: { username: string; displayName: string };
  isOwner: boolean;
}

/** The link of a completed workout; an open one is returned again. */
export async function createShareLink(sessionId: string): Promise<ShareLink> {
  return (await apiClient.post<ShareLink>(PATH, { session_id: sessionId })).data;
}

export async function listShareLinks(page: {
  limit: number;
  offset: number;
}): Promise<ShareLinkList> {
  return (await apiClient.get<ShareLinkList>(PATH, { params: page })).data;
}

export async function revokeShareLink(id: string): Promise<void> {
  await apiClient.delete(`${PATH}/${id}`);
}

export async function openShareLink(token: string): Promise<LinkedWorkout> {
  const headers = { [TOKEN_HEADER]: token };
  return (await apiClient.get<LinkedWorkout>(`${PATH}/open`, { headers })).data;
}
