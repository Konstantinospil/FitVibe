import { HttpError } from "../../utils/http.js";
import { insertAudit } from "../common/audit.util.js";
import { isAdult } from "./users.age-policy.js";
import { getMe } from "./users.service.js";
import {
  getDateOfBirth,
  profileExists,
  setDateOfBirthIfMissing,
} from "./users.profile.repository.js";
import type { UserDetail } from "./users.types.js";

/**
 * Set-once date of birth (US-24.1, ADR-054 §8, ADR-056 §6).
 *
 * An account without a date of birth may add one, once. After that only an
 * admin can correct it. The date is shown to the account owner only.
 */

export const DATE_OF_BIRTH_ALREADY_SET_CODE = "E.USER.DATE_OF_BIRTH_ALREADY_SET";
export const DATE_OF_BIRTH_SET_AUDIT_ACTION = "date_of_birth_set";

/** Adds the owner's own date of birth, and what it allows, to their profile view. */
export async function withOwnDateOfBirth(detail: UserDetail): Promise<UserDetail> {
  const dateOfBirth = await getDateOfBirth(detail.id);
  return {
    ...detail,
    profile: {
      alias: detail.profile?.alias ?? null,
      bio: detail.profile?.bio ?? null,
      weight: detail.profile?.weight ?? null,
      weightUnit: detail.profile?.weightUnit ?? null,
      fitnessLevel: detail.profile?.fitnessLevel ?? null,
      trainingFrequency: detail.profile?.trainingFrequency ?? null,
      dateOfBirth,
      isAdult: isAdult(dateOfBirth),
    },
  };
}

/**
 * Stores the date of birth when the account has none. `dateOfBirth` is already
 * validated against the registration rules. The audit entry records who and
 * when, never the date.
 *
 * @throws 409 E.USER.DATE_OF_BIRTH_ALREADY_SET when one is set
 * @throws 404 USER_NOT_FOUND when the account has no profile
 */
export async function setOwnDateOfBirth(
  userId: string,
  dateOfBirth: string,
  requestId: string | null = null,
): Promise<UserDetail> {
  const stored = await setDateOfBirthIfMissing(userId, dateOfBirth);
  if (!stored) {
    if (!(await profileExists(userId))) {
      throw new HttpError(404, "USER_NOT_FOUND", "USER_NOT_FOUND");
    }
    throw new HttpError(409, DATE_OF_BIRTH_ALREADY_SET_CODE, "DATE_OF_BIRTH_ALREADY_SET");
  }

  await insertAudit({
    actorUserId: userId,
    entityType: "users",
    action: DATE_OF_BIRTH_SET_AUDIT_ACTION,
    entityId: userId,
    requestId,
    metadata: {},
  });

  const detail = await getMe(userId);
  if (!detail) {
    throw new HttpError(404, "USER_NOT_FOUND", "USER_NOT_FOUND");
  }
  return withOwnDateOfBirth(detail);
}
