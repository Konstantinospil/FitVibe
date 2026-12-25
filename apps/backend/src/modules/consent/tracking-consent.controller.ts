import type { Request, Response } from "express";
import { HttpError, requireUserId } from "../../utils/http.js";
import { giveTrackingConsentSchema } from "./tracking-consent.schemas.js";
import * as service from "./tracking-consent.service.js";

/** GET /consent/daily-tracking */
export async function getTrackingConsentHandler(req: Request, res: Response): Promise<void> {
  res.json({ consent: await service.getTrackingConsent(requireUserId(req)) });
}

/** POST /consent/daily-tracking: agrees to the version of the text that was shown. */
export async function giveTrackingConsentHandler(req: Request, res: Response): Promise<void> {
  const userId = requireUserId(req);
  const parsed = giveTrackingConsentSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    throw new HttpError(400, "CONSENT_INVALID", "CONSENT_INVALID", parsed.error.flatten());
  }
  res.json({ consent: await service.giveTrackingConsent(userId, parsed.data.version) });
}

/** DELETE /consent/daily-tracking: withdraws and deletes; 204 also without a consent. */
export async function withdrawTrackingConsentHandler(req: Request, res: Response): Promise<void> {
  await service.withdrawTrackingConsent(requireUserId(req));
  res.status(204).send();
}
