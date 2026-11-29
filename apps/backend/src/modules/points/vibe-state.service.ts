import type { DomainCode } from "./points.types.js";
import { calculateVibeCapabilities, type VibeCapability } from "./vibe-capability.js";
import { VIBE_LEVEL_LIMITS } from "./vibe-level.constants.js";
import type { VibeLedgerEntry } from "./vibe-level.repository.js";

/*
 * Reads over the active Vibe ledger (`listActiveVibeLedger`), shared by the
 * Vibeform and Vibe balance so both show the same numbers.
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

/** A Vibe's level at `at`: the last change on or before it, or the starting level. */
export function levelAt(ledger: VibeLedgerEntry[], domain: DomainCode, at: Date): number {
  let level: number = VIBE_LEVEL_LIMITS.initial;
  for (const entry of ledger) {
    if (entry.at > at) {
      break;
    }
    if (entry.domain === domain) {
      level = entry.newLevel;
    }
  }
  return level;
}
