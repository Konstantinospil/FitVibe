import { readFileSync } from "node:fs";
import path from "node:path";
import { AUTH_SECURITY_POLICY } from "../../../apps/backend/src/config/security-policy.js";
import {
  HEART_RATE_LIMITS,
  RPE_LIMITS,
  SESSION_TEXT_LIMITS,
} from "../../../apps/backend/src/modules/sessions/sessions.normalization.js";
import { SESSION_BLOCK_LIMITS } from "../../../apps/backend/src/modules/sessions/sessions.blocks.js";
import {
  FEED_BILLBOARD_MAX_LIMIT,
  FEED_COMMENT_MAX_LENGTH,
  FEED_COMMENT_PAGE_MAX_LIMIT,
  FEED_REPORT_REASON_MAX_LENGTH,
} from "../../../apps/backend/src/modules/feed/feed.schemas.js";
import {
  WORKOUT_LIST_MAX_LIMIT,
  WORKOUT_NAME_LIMITS,
} from "../../../apps/backend/src/modules/workouts/workouts.schemas.js";
import { BODY_WEIGHT_KG_LIMITS } from "../../../apps/backend/src/utils/units.js";
import { TRACKING_CONSENT_VERSION } from "../../../apps/backend/src/modules/consent/tracking-consent.schemas.js";
import { ACCOUNT_LIMITS } from "../../../apps/frontend/src/config/account.js";
import { TRAINING_DATA_CONFIG } from "../../../apps/frontend/src/config/trainingSurfaces.js";

// The frontend checks these bounds before sending a request; the server enforces
// them. Both copies must agree or the form accepts what the server refuses.
describe("frontend limits mirror the server", () => {
  it.each(["en", "de", "fr", "es", "el"])(
    "the %s texts name the length of a username",
    (locale) => {
      const text = (file: string) =>
        readFileSync(
          path.resolve(__dirname, "../../../apps/frontend/src/i18n/locales", locale, file),
          "utf8",
        );
      const { aliasMinLength, aliasMaxLength } = AUTH_SECURITY_POLICY.account;
      const range = new RegExp(`${aliasMinLength}\\D{1,4}${aliasMaxLength}\\b`);
      expect(/"usernameHelp": "(.*)"/.exec(text("auth.json"))?.[1]).toMatch(range);
      expect(/"USER_USERNAME_INVALID": "(.*)"/.exec(text("common.json"))?.[1]).toMatch(range);
    },
  );

  it("account bounds match AUTH_SECURITY_POLICY", () => {
    const { account, password } = AUTH_SECURITY_POLICY;
    expect(ACCOUNT_LIMITS).toEqual({
      passwordMinLength: password.minLengthFloor,
      passwordMaxLength: password.maxLength,
      aliasMinLength: account.aliasMinLength,
      aliasMaxLength: account.aliasMaxLength,
      aliasChangeIntervalDays: account.aliasChangeIntervalDays,
      displayNameMaxLength: account.displayNameMaxLength,
      bioMaxLength: account.bioMaxLength,
      minAgeYears: account.minAgeYears,
      maxAgeYears: account.maxAgeYears,
      adultAgeYears: account.adultAgeYears,
    });
  });

  it("the consent to daily tracking has the same age and text version as the server (ADR-068)", () => {
    expect(TRAINING_DATA_CONFIG.trackingConsentAgeYears).toBe(
      AUTH_SECURITY_POLICY.account.trackingConsentAgeYears,
    );
    expect(TRAINING_DATA_CONFIG.trackingConsentVersion).toBe(TRACKING_CONSENT_VERSION);
  });

  it("set and session bounds match the sessions module", () => {
    expect(TRAINING_DATA_CONFIG.setRpeMin).toBe(RPE_LIMITS.min);
    expect(TRAINING_DATA_CONFIG.setRpeMax).toBe(RPE_LIMITS.max);
    expect(TRAINING_DATA_CONFIG.setHeartRateMinBpm).toBe(HEART_RATE_LIMITS.min);
    expect(TRAINING_DATA_CONFIG.setHeartRateMaxBpm).toBe(HEART_RATE_LIMITS.max);
    expect(TRAINING_DATA_CONFIG.sessionNoteMaxLength).toBe(SESSION_TEXT_LIMITS.noteMaxLength);
  });

  it("interval and circuit block bounds match SESSION_BLOCK_LIMITS (ADR-046)", () => {
    expect(TRAINING_DATA_CONFIG.blockRoundsMax).toBe(SESSION_BLOCK_LIMITS.maxRounds);
    expect(TRAINING_DATA_CONFIG.blockRoundsDefault).toBeLessThanOrEqual(
      SESSION_BLOCK_LIMITS.maxRounds,
    );
    expect(TRAINING_DATA_CONFIG.blockWorkMinSec).toBe(SESSION_BLOCK_LIMITS.minWorkSec);
    expect(TRAINING_DATA_CONFIG.blockWorkMaxSec).toBe(SESSION_BLOCK_LIMITS.maxWorkSec);
    expect(TRAINING_DATA_CONFIG.blockRestMaxSec).toBe(SESSION_BLOCK_LIMITS.maxRestSec);
    expect(TRAINING_DATA_CONFIG.blockNameMaxLength).toBe(SESSION_BLOCK_LIMITS.nameMaxLength);
    expect(TRAINING_DATA_CONFIG.blockCircuitMinExercises).toBe(
      SESSION_BLOCK_LIMITS.minCircuitMembers,
    );
  });

  it("workout name and Library page bounds match the workouts module (ADR-052)", () => {
    expect(TRAINING_DATA_CONFIG.workoutNameMinLength).toBe(WORKOUT_NAME_LIMITS.minLength);
    expect(TRAINING_DATA_CONFIG.workoutNameMaxLength).toBe(WORKOUT_NAME_LIMITS.maxLength);
    expect(TRAINING_DATA_CONFIG.libraryWorkoutPageSize).toBeLessThanOrEqual(WORKOUT_LIST_MAX_LIMIT);
  });

  it("feed comment, report and Billboard bounds match the feed module (ADR-053)", () => {
    expect(TRAINING_DATA_CONFIG.feedCommentMaxLength).toBe(FEED_COMMENT_MAX_LENGTH);
    expect(TRAINING_DATA_CONFIG.feedReportReasonMaxLength).toBe(FEED_REPORT_REASON_MAX_LENGTH);
    expect(TRAINING_DATA_CONFIG.feedCommentPageLimit).toBeLessThanOrEqual(
      FEED_COMMENT_PAGE_MAX_LIMIT,
    );
    expect(TRAINING_DATA_CONFIG.homeBillboardLimit).toBeLessThanOrEqual(FEED_BILLBOARD_MAX_LIMIT);
  });

  it("body weight bounds match the units module", () => {
    expect(TRAINING_DATA_CONFIG.bodyWeightMinKg).toBe(BODY_WEIGHT_KG_LIMITS.min);
    expect(TRAINING_DATA_CONFIG.bodyWeightMaxKg).toBe(BODY_WEIGHT_KG_LIMITS.max);
  });
});
