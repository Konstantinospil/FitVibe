import type { Knex } from "knex";
import { HttpError } from "../../utils/http.js";
import { PARAMETER_REGISTRY } from "../parameters/parameters.registry.js";
import { getParameter } from "../parameters/parameters.runtime.js";
import { getDateOfBirth } from "./users.profile.repository.js";

/**
 * Age-based access (FR-017, ADR-054 §8, ADR-056).
 *
 * An account is an adult when its date of birth is on or before
 * {@link latestAdultBirthDate} for today (UTC). Every other account, a minor or
 * an account without a date of birth, is restricted. Nothing is stored: the rule
 * runs on each gated request, so the gate lifts on the 18th birthday.
 *
 * This module is the one owner of the rule (ADR-055). Read-side SQL filters pass
 * {@link latestAdultBirthDate} as a parameter instead of re-deriving it.
 */

export const AGE_RESTRICTED_STATUS = 403;
export const AGE_RESTRICTED_CODE = "E.USER.AGE_RESTRICTED";
export const AGE_RESTRICTED_MESSAGE = "AGE_RESTRICTED";

/** Visibility values a restricted account may still use (ADR-054 §8). */
const UNRESTRICTED_VISIBILITY = "private";

const ISO_DATE_LENGTH = "YYYY-MM-DD".length;

/** Days in a month of a year (UTC), so a date can be clamped to the month end. */
function daysInMonthUtc(year: number, monthIndex: number): number {
  return new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
}

/**
 * The latest date of birth that is `ageYears` old on `now`'s UTC calendar day, as
 * `YYYY-MM-DD`: today minus that many years, clamped to the end of the
 * month (29 February becomes 28 February in a common year). This matches
 * PostgreSQL's `date - interval 'N years'`, and means someone born on
 * 29 February has their birthday on 1 March in a common year.
 */
function latestBirthDate(ageYears: number, now: Date): string {
  const year = now.getUTCFullYear() - ageYears;
  const month = now.getUTCMonth();
  const day = Math.min(now.getUTCDate(), daysInMonthUtc(year, month));
  return new Date(Date.UTC(year, month, day)).toISOString().slice(0, ISO_DATE_LENGTH);
}

/** The latest date of birth that is an adult on `now`'s UTC calendar day. */
export function latestAdultBirthDate(now: Date = new Date()): string {
  return latestBirthDate(getParameter("adult_age_years", now), now);
}

/** Whether a date of birth has reached an age; a missing or malformed date has not. */
function hasReachedAge(
  dateOfBirth: string | null | undefined,
  ageYears: number,
  now: Date,
): boolean {
  if (typeof dateOfBirth !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(dateOfBirth)) {
    return false;
  }
  // ISO dates of the same length compare correctly as strings.
  return dateOfBirth <= latestBirthDate(ageYears, now);
}

/**
 * Whether a date of birth (`YYYY-MM-DD`) is an adult on `now`'s UTC day.
 * A missing or malformed date is not an adult.
 */
export function isAdult(dateOfBirth: string | null | undefined, now: Date = new Date()): boolean {
  return hasReachedAge(dateOfBirth, getParameter("adult_age_years", now), now);
}

/** Whether the account is an adult today; reads its date of birth once. */
export async function isAdultAccount(
  userId: string,
  now: Date = new Date(),
  trx?: Knex.Transaction,
): Promise<boolean> {
  return isAdult(await getDateOfBirth(userId, trx), now);
}

export function ageRestrictedError(): HttpError {
  return new HttpError(AGE_RESTRICTED_STATUS, AGE_RESTRICTED_CODE, AGE_RESTRICTED_MESSAGE);
}

/** Refuse with 403 `E.USER.AGE_RESTRICTED` unless the account is an adult. */
export async function assertAdultAccount(userId: string, now: Date = new Date()): Promise<void> {
  if (!(await isAdultAccount(userId, now))) {
    throw ageRestrictedError();
  }
}

/** Whether the account may consent to daily tracking today (ADR-068, US-25.5-AC04). */
export async function isTrackingConsentAgeAccount(
  userId: string,
  trx?: Knex.Transaction,
  now: Date = new Date(),
): Promise<boolean> {
  return hasReachedAge(
    await getDateOfBirth(userId, trx),
    getParameter("tracking_consent_age_years", now),
    now,
  );
}

/**
 * The minimum age if the account is younger, otherwise null (ADR-080). Registration never
 * accepts a younger person, so this happens only after the age was raised. An account
 * without a date of birth isn't younger as far as anyone knows.
 */
export async function belowMinimumAge(
  userId: string,
  now: Date = new Date(),
): Promise<number | null> {
  const minimumAge = getParameter("min_account_age_years", now);
  if (minimumAge === PARAMETER_REGISTRY.min_account_age_years.min) {
    return null;
  }
  const dateOfBirth = await getDateOfBirth(userId);
  return !dateOfBirth || hasReachedAge(dateOfBirth, minimumAge, now) ? null : minimumAge;
}

/** Refuse with 403 `E.USER.AGE_RESTRICTED` unless the account may consent to daily tracking. */
export async function assertTrackingConsentAge(
  userId: string,
  trx?: Knex.Transaction,
): Promise<void> {
  if (!(await isTrackingConsentAgeAccount(userId, trx))) {
    throw ageRestrictedError();
  }
}

/**
 * Refuse a requested session visibility other than private for a restricted
 * account. An omitted visibility is allowed; callers that inherit a visibility
 * use {@link visibilityForAccount} instead.
 */
export async function assertVisibilityAllowed(
  userId: string,
  visibility: string | null | undefined,
): Promise<void> {
  if (visibility === undefined || visibility === null || visibility === UNRESTRICTED_VISIBILITY) {
    return;
  }
  await assertAdultAccount(userId);
}

/**
 * The visibility a copy may inherit: unchanged for an adult, private for a
 * restricted account, so copying stays open to restricted accounts without
 * re-sharing anything (ADR-056).
 */
export async function visibilityForAccount<T extends string>(
  userId: string,
  inherited: T,
): Promise<T | typeof UNRESTRICTED_VISIBILITY> {
  if (inherited === UNRESTRICTED_VISIBILITY) {
    return inherited;
  }
  return (await isAdultAccount(userId)) ? inherited : UNRESTRICTED_VISIBILITY;
}
