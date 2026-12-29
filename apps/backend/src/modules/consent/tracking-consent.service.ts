import type { Knex } from "knex";
import { HttpError } from "../../utils/http.js";
import { insertAudit } from "../common/audit.util.js";
import { deleteAllFasts, withAthleteLocked } from "../fasts/fasts.repository.js";
import { deleteAllEntries } from "../journal/journal.repository.js";
import { deleteImportedWeights } from "../measurements/measurements.repository.js";
import { removeStorageObjects } from "../../services/mediaStorage.service.js";
import {
  assertTrackingConsentAge,
  isTrackingConsentAgeAccount,
} from "../users/users.age-policy.js";
import { getParameter } from "../parameters/parameters.runtime.js";
import { deleteAllProgressPhotos } from "../users/users.body-progress.repository.js";
import { closeConsents, findOpenConsent, insertConsent } from "./tracking-consent.repository.js";
import { TRACKING_CONSENT_VERSION } from "./tracking-consent.schemas.js";

/**
 * Explicit consent to daily tracking (ADR-068, US-25.5): Journal entries, fasts,
 * weights imported from a file and progress photos (ADR-071). This module is the one owner of the rule.
 */
export interface TrackingConsentStatus {
  given: boolean;
  givenAt: string | null;
  /** Whether the account's date of birth allows consent; false without one. */
  eligible: boolean;
  /** The youngest age for this consent (ADR-080). */
  minimumAgeYears: number;
}

const audit = (userId: string, action: string, version: string) =>
  insertAudit({
    actorUserId: userId,
    entityType: "user_consent",
    action,
    entityId: userId,
    metadata: { purpose: "daily_tracking", version },
  });

export async function getTrackingConsent(userId: string): Promise<TrackingConsentStatus> {
  const [givenAt, eligible] = await Promise.all([
    findOpenConsent(userId, TRACKING_CONSENT_VERSION),
    isTrackingConsentAgeAccount(userId),
  ]);
  return {
    given: givenAt !== undefined,
    givenAt: givenAt?.toISOString() ?? null,
    eligible,
    minimumAgeYears: getParameter("tracking_consent_age_years"),
  };
}

/** Records consent to the text the athlete saw; agreeing twice keeps the first. */
export async function giveTrackingConsent(
  userId: string,
  version: string,
): Promise<TrackingConsentStatus> {
  await assertTrackingConsentAge(userId);
  if (version !== TRACKING_CONSENT_VERSION) {
    throw new HttpError(409, "E.CONSENT.VERSION_OUTDATED", "CONSENT_VERSION_OUTDATED");
  }
  const { givenAt, isNew } = await withAthleteLocked(userId, async (trx) => {
    const earlier = await findOpenConsent(userId, version, trx);
    return {
      givenAt: earlier ?? (await insertConsent(userId, version, trx)),
      isNew: earlier === undefined,
    };
  });
  if (isNew) {
    await audit(userId, "consent_given", version);
  }
  return {
    given: true,
    givenAt: givenAt.toISOString(),
    eligible: true,
    minimumAgeYears: getParameter("tracking_consent_age_years"),
  };
}

/**
 * Withdraws and deletes what the consent covered, in one transaction. The data
 * goes even without an open consent, so nothing is left behind. The photo files
 * go last: if one can't be deleted, nothing is reported as withdrawn.
 */
export async function withdrawTrackingConsent(userId: string): Promise<void> {
  const versions = await withAthleteLocked(userId, async (trx) => {
    await deleteAllEntries(userId, trx);
    await deleteAllFasts(userId, trx);
    await deleteImportedWeights(userId, trx);
    const photoFiles = await deleteAllProgressPhotos(userId, trx);
    const closed = await closeConsents(userId, trx);
    await removeStorageObjects(photoFiles);
    return closed;
  });
  for (const version of versions) {
    await audit(userId, "consent_withdrawn", version);
  }
}

/** Refuses with 403 unless the athlete is old enough and has agreed to the current text. */
export async function assertTrackingConsent(userId: string, trx?: Knex.Transaction): Promise<void> {
  await assertTrackingConsentAge(userId, trx);
  if ((await findOpenConsent(userId, TRACKING_CONSENT_VERSION, trx)) === undefined) {
    throw new HttpError(403, "E.CONSENT.REQUIRED", "CONSENT_REQUIRED");
  }
}

/**
 * Runs a change to daily tracking data with the athlete's row held. A withdrawal
 * holds the same row, so a save can't slip in after its data was deleted.
 */
export async function withTrackingConsent<T>(
  userId: string,
  work: (trx: Knex.Transaction) => Promise<T>,
): Promise<T> {
  return withAthleteLocked(userId, async (trx) => {
    await assertTrackingConsent(userId, trx);
    return work(trx);
  });
}
