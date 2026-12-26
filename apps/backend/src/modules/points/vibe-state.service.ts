import type { DomainCode } from "./points.types.js";
import { calculateVibeCapabilities, type VibeCapability } from "./vibe-capability.js";
import { VIBE_DOMAIN_CODES } from "./vibe-level.constants.js";
import type { VibeLedgerEntry } from "./vibe-level.repository.js";

/*
 * Reads over the active Vibe ledger (`listActiveVibeLedger`), shared by the
 * Vibeform, Vibe balance, the Dashboard and the session page, so all of them
 * show the same numbers.
 */

/** Session impacts only: decay and manual rows don't train a Vibe. */
export function trainingEvents(ledger: VibeLedgerEntry[]) {
  return ledger
    .filter((entry) => entry.reason === "session_completed")
    .map((entry) => ({
      domain: entry.domain,
      at: entry.at,
      impact: entry.impact,
      sessionId: entry.sessionId,
    }));
}

/** ADR-041 capability per Vibe at `at`. */
export function capabilitiesFromLedger(
  ledger: VibeLedgerEntry[],
  at: Date,
): Map<DomainCode, VibeCapability> {
  return calculateVibeCapabilities(trainingEvents(ledger), at);
}

/** A Vibe's level at `at` (ADR-061), or 0 when it was never trained. */
export function levelAt(ledger: VibeLedgerEntry[], domain: DomainCode, at: Date): number {
  return capabilitiesFromLedger(ledger, at).get(domain)?.capability ?? 0;
}

export interface VibeStanding {
  vibe: DomainCode;
  level: number;
  /** Lifetime points the athlete's workouts earned on the Vibe; they never decay. */
  points: number;
  last_trained_at: string | null;
}

/** Every Vibe's level and lifetime points at `at`, in canonical order (ADR-061). */
export function standingsFromLedger(ledger: VibeLedgerEntry[], at: Date): VibeStanding[] {
  const states = capabilitiesFromLedger(ledger, at);
  return VIBE_DOMAIN_CODES.map((vibe) => ({
    vibe,
    level: states.get(vibe)?.capability ?? 0,
    points: ledger
      .filter(
        (entry) => entry.domain === vibe && entry.reason === "session_completed" && entry.at <= at,
      )
      .reduce((sum, entry) => sum + entry.points, 0),
    last_trained_at: states.get(vibe)?.lastTrainedAt ?? null,
  }));
}

export interface SessionLevelChange {
  previousLevel: number;
  newLevel: number;
}

/**
 * How one session moved a Vibe's level: the level when it was completed, without
 * and with the session. Later training doesn't change the answer.
 */
export function sessionLevelChange(
  ledger: VibeLedgerEntry[],
  domain: DomainCode,
  sessionId: string,
): SessionLevelChange {
  const entry = ledger.find((row) => row.sessionId === sessionId && row.domain === domain);
  if (!entry) {
    return { previousLevel: 0, newLevel: 0 };
  }
  const others = ledger.filter((row) => row.sessionId !== sessionId);
  return {
    previousLevel: levelAt(others, domain, entry.at),
    newLevel: levelAt(ledger, domain, entry.at),
  };
}
