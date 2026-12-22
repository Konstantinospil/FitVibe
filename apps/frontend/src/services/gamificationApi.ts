import type { VibeKey } from "../constants/vibes";
import { apiClient } from "./httpApi";

// Points API
/** GET /points: the balance and the latest points events (backend PointsSummary). */
export interface PointsBalance {
  balance: number;
  recent: Array<{
    id: string;
    source_type: string;
    source_id: string | null;
    points: number;
    awarded_at: string;
  }>;
}

export interface PointsHistoryEntry {
  id: string;
  type?: string;
  points: number;
  description?: string;
  reason?: string;
  createdAt: string;
  awardedAt?: string;
  sessionId?: string | null;
  exerciseId?: string;
}

export interface PointsHistoryResponse {
  entries: PointsHistoryEntry[];
  total: number;
  limit: number;
  offset: number;
}

export async function getPointsBalance(): Promise<PointsBalance> {
  const res = await apiClient.get<PointsBalance>("/api/v1/points");
  return res.data;
}

export async function getPointsHistory(params?: {
  limit?: number;
  offset?: number;
}): Promise<PointsHistoryResponse> {
  const res = await apiClient.get<PointsHistoryResponse>("/api/v1/points/history", { params });
  return res.data;
}

// Badges API
export interface Badge {
  id: string;
  code: string;
  name: string;
  description: string;
  iconUrl?: string;
  category?: string;
  rarity?: "common" | "rare" | "epic" | "legendary";
  earnedAt?: string;
  progress?: number;
  maxProgress?: number;
}

export interface BadgeCatalogResponse {
  badges: Badge[];
  total: number;
}

export interface UserBadgesResponse {
  badges: Badge[];
  total: number;
}

export async function getUserBadges(): Promise<UserBadgesResponse> {
  const res = await apiClient.get<UserBadgesResponse>("/api/v1/points/badges/earned");
  return res.data;
}

export async function getBadgeCatalog(): Promise<BadgeCatalogResponse> {
  const res = await apiClient.get<BadgeCatalogResponse>("/api/v1/points/badges");
  return res.data;
}

/** One Vibe's level (from 0, no upper limit, falling with rest) and lifetime points (ADR-061). */
export interface VibeStanding {
  vibe: VibeKey;
  level: number;
  points: number;
  last_trained_at: string | null;
}

export async function getVibeStandings(): Promise<VibeStanding[]> {
  const res = await apiClient.get<{ vibes: VibeStanding[] }>("/api/v1/points/vibes");
  return res.data.vibes;
}

// Leaderboards (ADR-048)
export const LEADERBOARD_SCOPES = ["global", "friends"] as const;
export type LeaderboardScope = (typeof LEADERBOARD_SCOPES)[number];
export const LEADERBOARD_PERIODS = ["week", "month"] as const;
export type LeaderboardPeriod = (typeof LEADERBOARD_PERIODS)[number];

export interface LeaderboardEntry {
  rank: number;
  user: { id: string; username: string; displayName: string };
  points: number;
  badges: number;
}

export interface Leaderboard {
  leaderboard: LeaderboardEntry[];
  /** The viewer's own place, even beyond the limit; null without points in the period. */
  viewer: LeaderboardEntry | null;
}

export async function getLeaderboard(params: {
  scope: LeaderboardScope;
  period: LeaderboardPeriod;
  limit?: number;
}): Promise<Leaderboard> {
  const res = await apiClient.get<Leaderboard>("/api/v1/feed/leaderboard", { params });
  return res.data;
}
