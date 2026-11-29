import type { Knex } from "knex";

import { db } from "../../db/connection.js";
import type {
  DomainCode,
  DomainVibeLevel,
  InsertVibeLevelChange,
  VibeLevelChangeRecord,
} from "./points.types.js";

const VIBE_LEVEL_LOCK_PREFIX = "fitvibe:vibe-level";

function executor(trx?: Knex.Transaction) {
  return trx ?? db;
}

function toIsoString(value: unknown): string {
  if (!value) {
    return new Date().toISOString();
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (typeof value === "string") {
    return new Date(value).toISOString();
  }
  return new Date(value as number).toISOString();
}

function toRecord(value: unknown): Record<string, unknown> {
  if (typeof value === "string") {
    try {
      const parsed: unknown = JSON.parse(value);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      return {};
    }
    return {};
  }
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return {};
}

interface DomainVibeLevelRow {
  user_id: string;
  domain_code: string;
  vibe_level: string | number;
  rating_deviation: string | number;
  volatility: string | number;
  last_updated_at: Date | string | number | null;
  created_at: Date | string | number | null;
  updated_at: Date | string | number | null;
}

interface VibeLevelChangeRow {
  id: string;
  user_id: string;
  domain_code: string;
  session_id: string | null;
  old_vibe_level: string | number;
  new_vibe_level: string | number;
  old_rd: string | number;
  new_rd: string | number;
  change_amount: string | number;
  performance_score: string | number | null;
  domain_impact: string | number | null;
  points_awarded: string | number | null;
  change_reason: string;
  metadata: unknown;
  created_at: Date | string | number | null;
  /** False once a gamification rebuild superseded the row. */
  is_active?: boolean;
}

function toDomainVibeLevel(row: DomainVibeLevelRow): DomainVibeLevel {
  return {
    user_id: row.user_id,
    domain_code: row.domain_code as DomainCode,
    vibe_level: Number(row.vibe_level),
    rating_deviation: Number(row.rating_deviation),
    volatility: Number(row.volatility),
    last_updated_at: toIsoString(row.last_updated_at),
    created_at: toIsoString(row.created_at),
    updated_at: toIsoString(row.updated_at),
  };
}

function toVibeLevelChangeRecord(row: VibeLevelChangeRow): VibeLevelChangeRecord {
  return {
    id: row.id,
    user_id: row.user_id,
    domain_code: row.domain_code as DomainCode,
    session_id: row.session_id ?? null,
    old_vibe_level: Number(row.old_vibe_level),
    new_vibe_level: Number(row.new_vibe_level),
    old_rd: Number(row.old_rd),
    new_rd: Number(row.new_rd),
    change_amount: Number(row.change_amount),
    performance_score:
      row.performance_score === null || row.performance_score === undefined
        ? null
        : Number(row.performance_score),
    domain_impact:
      row.domain_impact === null || row.domain_impact === undefined
        ? null
        : Number(row.domain_impact),
    points_awarded:
      row.points_awarded === null || row.points_awarded === undefined
        ? null
        : Number(row.points_awarded),
    change_reason: row.change_reason as "session_completed" | "decay" | "manual_adjustment",
    metadata: toRecord(row.metadata),
    created_at: toIsoString(row.created_at),
  };
}

export async function lockVibeLevelsForUser(userId: string, trx: Knex.Transaction): Promise<void> {
  await trx.raw("SELECT pg_advisory_xact_lock(hashtext(?))", [
    `${VIBE_LEVEL_LOCK_PREFIX}:${userId}`,
  ]);
}

export async function getDomainVibeLevel(
  userId: string,
  domainCode: DomainCode,
  trx?: Knex.Transaction,
): Promise<DomainVibeLevel | undefined> {
  const exec = executor(trx);
  const row = await exec<DomainVibeLevelRow>("user_domain_vibe_levels")
    .where({ user_id: userId, domain_code: domainCode })
    .first();

  return row ? toDomainVibeLevel(row) : undefined;
}

export async function getAllDomainVibeLevels(
  userId: string,
  trx?: Knex.Transaction,
): Promise<Map<DomainCode, DomainVibeLevel>> {
  const exec = executor(trx);
  const rows = await exec<DomainVibeLevelRow>("user_domain_vibe_levels")
    .where({ user_id: userId })
    .select<DomainVibeLevelRow[]>([
      "user_id",
      "domain_code",
      "vibe_level",
      "rating_deviation",
      "volatility",
      "last_updated_at",
      "created_at",
      "updated_at",
    ]);

  const map = new Map<DomainCode, DomainVibeLevel>();
  for (const row of rows) {
    map.set(row.domain_code as DomainCode, toDomainVibeLevel(row));
  }
  return map;
}

export async function getStaleDomainVibeLevels(
  cutoffIso: string,
  trx?: Knex.Transaction,
  userId?: string,
): Promise<DomainVibeLevel[]> {
  const exec = executor(trx);
  const query = exec<DomainVibeLevelRow>("user_domain_vibe_levels").where(
    "last_updated_at",
    "<",
    cutoffIso,
  );
  if (userId) {
    query.andWhere({ user_id: userId });
  }
  const rows = await query.select<DomainVibeLevelRow[]>([
    "user_id",
    "domain_code",
    "vibe_level",
    "rating_deviation",
    "volatility",
    "last_updated_at",
    "created_at",
    "updated_at",
  ]);

  return rows.map(toDomainVibeLevel);
}

export async function updateDomainVibeLevel(
  userId: string,
  domainCode: DomainCode,
  vibeLevel: number,
  ratingDeviation: number,
  volatility: number,
  trx?: Knex.Transaction,
  effectiveAt?: string,
): Promise<void> {
  const exec = executor(trx);
  const now = new Date().toISOString();
  const lastUpdatedAt = effectiveAt ?? now;

  await exec("user_domain_vibe_levels")
    .insert({
      user_id: userId,
      domain_code: domainCode,
      vibe_level: vibeLevel,
      rating_deviation: ratingDeviation,
      volatility,
      last_updated_at: lastUpdatedAt,
      created_at: now,
      updated_at: now,
    })
    .onConflict(["user_id", "domain_code"])
    .merge({
      vibe_level: vibeLevel,
      rating_deviation: ratingDeviation,
      volatility,
      last_updated_at: lastUpdatedAt,
      updated_at: now,
    });
}

/**
 * The Vibe level changes one completed session caused for its owner, as they stand
 * now: a gamification rebuild supersedes old rows and writes new active ones.
 */
export async function listActiveSessionVibeChanges(
  userId: string,
  sessionId: string,
): Promise<VibeLevelChangeRecord[]> {
  const rows = await db<VibeLevelChangeRow>("vibe_level_changes")
    .where({
      user_id: userId,
      session_id: sessionId,
      change_reason: "session_completed",
      is_active: true,
    })
    .orderBy("domain_code", "asc")
    .select("*");
  return rows.map(toVibeLevelChangeRecord);
}

/** One active Vibe level change, dated when its training happened. */
export interface VibeLedgerEntry {
  domain: DomainCode;
  reason: VibeLevelChangeRecord["change_reason"];
  sessionId: string | null;
  /** The session's completion time; for decay rows, when the decay ran. */
  at: Date;
  /** `domain_impact`, 0–1; 0 when unknown or not a session. */
  impact: number;
  points: number;
  newLevel: number;
}

interface VibeLedgerRow {
  domain_code: string;
  session_id: string | null;
  change_reason: string;
  domain_impact: string | number | null;
  points_awarded: string | number | null;
  new_vibe_level: string | number;
  event_at: Date | string;
}

/**
 * The athlete's active Vibe level changes up to `until`, oldest first.
 *
 * A gamification rebuild supersedes every row and re-inserts the replayed ones
 * with a new `created_at`, so only active rows count, and a session's change is
 * dated by the session's completion time rather than when the row was written.
 */
export async function listActiveVibeLedger(
  userId: string,
  until: Date,
  trx?: Knex.Transaction,
): Promise<VibeLedgerEntry[]> {
  const eventAt = "COALESCE(s.completed_at, vlc.created_at)";
  const rows = await executor(trx)("vibe_level_changes as vlc")
    .leftJoin("sessions as s", "s.id", "vlc.session_id")
    .where({ "vlc.user_id": userId, "vlc.is_active": true })
    .whereRaw(`${eventAt} <= ?`, [until.toISOString()])
    .select<VibeLedgerRow[]>(
      "vlc.domain_code",
      "vlc.session_id",
      "vlc.change_reason",
      "vlc.domain_impact",
      "vlc.points_awarded",
      "vlc.new_vibe_level",
      db.raw(`${eventAt} as event_at`),
    )
    .orderByRaw(`${eventAt} asc, vlc.created_at asc`);

  return rows.map((row) => ({
    domain: row.domain_code as DomainCode,
    reason: row.change_reason as VibeLedgerEntry["reason"],
    sessionId: row.session_id,
    at: new Date(row.event_at),
    impact: row.change_reason === "session_completed" ? Number(row.domain_impact ?? 0) : 0,
    points: Number(row.points_awarded ?? 0),
    newLevel: Number(row.new_vibe_level),
  }));
}

export async function insertVibeLevelChange(
  change: InsertVibeLevelChange,
  trx?: Knex.Transaction,
): Promise<VibeLevelChangeRecord> {
  const exec = executor(trx);
  const [row] = await exec<VibeLevelChangeRow>("vibe_level_changes")
    .insert({
      user_id: change.user_id,
      domain_code: change.domain_code,
      session_id: change.session_id ?? null,
      old_vibe_level: change.old_vibe_level,
      new_vibe_level: change.new_vibe_level,
      old_rd: change.old_rd,
      new_rd: change.new_rd,
      change_amount: change.change_amount,
      performance_score: change.performance_score ?? null,
      domain_impact: change.domain_impact ?? null,
      points_awarded: change.points_awarded ?? null,
      change_reason: change.change_reason,
      metadata: change.metadata,
    })
    .returning<VibeLevelChangeRow[]>(["*"]);

  return toVibeLevelChangeRecord(row);
}
