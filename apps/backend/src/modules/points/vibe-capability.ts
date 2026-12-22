import { MS_PER_DAY } from "../../utils/units.js";
import type { DomainCode } from "./points.types.js";
import { VIBE_DOMAIN_CODES } from "./vibe-level.constants.js";

/*
 * ADR-041: a per-Vibe capability with experience-softened decay. It is a
 * training-derived estimate that drives the Vibeform, Vibe balance and the Vibe
 * level athletes see (ADR-061). Points, leaderboards and the internal
 * progression rating (ADR-034) never read it.
 *
 *   Retention(E, R) = exp(− k0_v / ln(E + e) · R^p)
 *   C               = V · ln(E + 1) · Retention(E, R)
 *
 * V is the stored volume, E the days since the Vibe was first trained and R the
 * days since it was last trained. Everything is computed at read time from the
 * completed sessions, so it can be rebuilt after any recalibration.
 */

/** p: the decay starts slowly after a session and speeds up the longer the rest. */
export const CAPABILITY_DECAY_EXPONENT = 1.5;

/** The experience, in days, at which each Vibe's half-life below holds. */
export const CAPABILITY_REFERENCE_EXPERIENCE_DAYS = 30;

/**
 * Calibration: days off after which an athlete with the reference experience
 * keeps half their stored volume on the Vibe. Structural Vibes decay slower
 * than metabolic ones; skills are kept longest and recovery habits fade fastest.
 * Endurance's 21 days and Explosivity's 30 bracket the ADR's reference (k0 = 0.0147).
 */
export const CAPABILITY_HALF_LIFE_DAYS: Readonly<Record<DomainCode, number>> = {
  strength: 45,
  agility: 35,
  endurance: 21,
  explosivity: 30,
  intelligence: 60,
  regeneration: 14,
};

/** The display floor: a share of the athlete's own peak that capability never drops below. */
export const CAPABILITY_FLOOR_SHARE = 0.15;

/**
 * Volume unit: a session's stored impact on the Vibe (0–1, `domain_impact`). One
 * full session counts as one, whatever the athlete's level, so volume can't be
 * farmed by bigger numbers within a session.
 *
 * A session restarts the rest clock only when its impact reaches this minimum,
 * so near-empty "token" sessions can't hold the decay off (ADR-041 §8).
 */
export const CAPABILITY_MIN_RESET_IMPACT = 0.25;

/**
 * Starter peak: the capability of the reference athlete, who trained the Vibe
 * fully this many times in their first CAPABILITY_REFERENCE_EXPERIENCE_DAYS.
 * Form is measured against it until the athlete's own peak is higher, so a
 * first session never shows full form.
 */
export const CAPABILITY_STARTER_SESSIONS = 8;

/** k0_v from its half-life: Retention(E_ref, H) = ½. */
export function decayFactor(domain: DomainCode): number {
  const halfLife = CAPABILITY_HALF_LIFE_DAYS[domain];
  return (
    (Math.LN2 * Math.log(CAPABILITY_REFERENCE_EXPERIENCE_DAYS + Math.E)) /
    halfLife ** CAPABILITY_DECAY_EXPONENT
  );
}

/** Retention(E, R) for a Vibe: the share of stored volume kept after R days of rest. */
export function retention(domain: DomainCode, experienceDays: number, restDays: number): number {
  const e = Math.max(0, experienceDays);
  const r = Math.max(0, restDays);
  return Math.exp((-decayFactor(domain) / Math.log(e + Math.E)) * r ** CAPABILITY_DECAY_EXPONENT);
}

const experienceMultiplier = (experienceDays: number) => Math.log(Math.max(0, experienceDays) + 1);

/**
 * The level's experience multiplier starts at 1 rather than 0, so a first full
 * workout is worth one level straight away (ADR-061).
 */
const levelMultiplier = (experienceDays: number) => Math.log(Math.max(0, experienceDays) + Math.E);

export const CAPABILITY_STARTER_PEAK =
  CAPABILITY_STARTER_SESSIONS * experienceMultiplier(CAPABILITY_REFERENCE_EXPERIENCE_DAYS);

/** A completed session's impact on one Vibe. */
export interface VibeTrainingEvent {
  domain: DomainCode;
  at: Date;
  /** `domain_impact`, 0–1. */
  impact: number;
}

export interface VibeCapability {
  domain: DomainCode;
  /** Capability for display: never below the floor share of the peak. */
  capability: number;
  peak: number;
  /** Capability ÷ max(peak, starter peak), in [0, 1]; null when the Vibe was never trained. */
  form: number | null;
  /**
   * The Vibe level athletes see (ADR-061): 0 before any training, no upper
   * limit, decaying with rest like capability and with the same floor.
   */
  level: number;
  lastTrainedAt: string | null;
}

const days = (from: Date, to: Date) => (to.getTime() - from.getTime()) / MS_PER_DAY;

/**
 * Folds one Vibe's sessions, oldest first, into its capability at `at`.
 * Sessions after `at` are ignored.
 */
function capabilityForVibe(
  domain: DomainCode,
  events: VibeTrainingEvent[],
  at: Date,
): VibeCapability {
  let first: Date | null = null;
  let last: Date | null = null;
  let volume = 0;
  let peak = 0;
  let levelPeak = 0;

  for (const event of events) {
    if (event.at > at) {
      break;
    }
    if (first === null || last === null) {
      first = event.at;
      last = event.at;
      volume = event.impact;
    } else if (event.impact >= CAPABILITY_MIN_RESET_IMPACT) {
      volume =
        volume * retention(domain, days(first, event.at), days(last, event.at)) + event.impact;
      last = event.at;
    } else {
      // A token session adds its volume but leaves the rest clock running.
      volume += event.impact;
    }
    peak = Math.max(peak, volume * experienceMultiplier(days(first, event.at)));
    levelPeak = Math.max(levelPeak, volume * levelMultiplier(days(first, event.at)));
  }

  if (first === null || last === null) {
    return { domain, capability: 0, peak: 0, form: null, level: 0, lastTrainedAt: null };
  }

  const experience = days(first, at);
  const retained = volume * retention(domain, experience, days(last, at));
  const current = retained * experienceMultiplier(experience);
  peak = Math.max(peak, current);
  const capability = Math.max(current, CAPABILITY_FLOOR_SHARE * peak);
  const form = Math.min(1, capability / Math.max(peak, CAPABILITY_STARTER_PEAK));
  const level = Math.max(
    retained * levelMultiplier(experience),
    CAPABILITY_FLOOR_SHARE * levelPeak,
  );
  return { domain, capability, peak, form, level, lastTrainedAt: last.toISOString() };
}

/**
 * Capability per Vibe at `at`, in canonical Vibe order. The one calculation
 * every page reads (ADR-041): the frontend never computes it.
 */
export function calculateVibeCapabilities(
  events: VibeTrainingEvent[],
  at: Date,
): Map<DomainCode, VibeCapability> {
  const sorted = [...events].sort((a, b) => a.at.getTime() - b.at.getTime());
  return new Map(
    VIBE_DOMAIN_CODES.map((domain) => [
      domain,
      capabilityForVibe(
        domain,
        sorted.filter((event) => event.domain === domain),
        at,
      ),
    ]),
  );
}
