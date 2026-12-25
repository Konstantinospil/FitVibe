import { z } from "zod";

/**
 * Version of the consent text (`trackingConsent` in the app's texts). Change it,
 * here and in the frontend's `config/account.ts`, whenever the data, the purpose
 * or the way to withdraw changes: athletes are then asked again (US-25.5-AC02).
 */
export const TRACKING_CONSENT_VERSION = "2026-12-25";

export const giveTrackingConsentSchema = z
  .object({ version: z.string().min(1).max(TRACKING_CONSENT_VERSION.length) })
  .strict();
