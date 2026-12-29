import crypto from "node:crypto";
import { AUTH_SECURITY_POLICY } from "../../config/security-policy.js";
import { HttpError } from "../../utils/http.js";
import { getLegalActionStatus } from "../legal/legal.service.js";
import { claimAuthToken } from "./auth.repository.js";
import { issueAuthToken, TOKEN_TYPES } from "./auth.tokens.service.js";

const REFUSED_STATUS = 403;
const SECONDS_PER_MINUTE = 60;
export const TERMS_PASS_TTL_SECONDS =
  AUTH_SECURITY_POLICY.termsAcceptance.ttlMinutes * SECONDS_PER_MINUTE;

/**
 * Sign-in or refresh is refused until the person accepts the current terms. Every
 * credential was checked before this point, so the person may accept them (ADR-078).
 */
export class TermsOutdatedError extends HttpError {
  // Private, so that neither the answer nor a log line can contain it.
  readonly #userId: string;

  constructor(userId: string) {
    super(REFUSED_STATUS, "TERMS_VERSION_OUTDATED", "TERMS_VERSION_OUTDATED");
    this.#userId = userId;
  }

  /** A one-time pass that can accept the terms for this person, and nothing else. */
  issuePass(): Promise<string> {
    return issueAuthToken(this.#userId, TOKEN_TYPES.TERMS_ACCEPTANCE, TERMS_PASS_TTL_SECONDS);
  }
}

export async function assertTermsRequirementSatisfied(userId: string): Promise<void> {
  const status = await getLegalActionStatus(userId, "terms");
  if (status.needsAction) {
    throw new TermsOutdatedError(userId);
  }
}

/** The person a pass was issued to. A pass works once. */
export async function redeemTermsPass(pass: string): Promise<string | null> {
  const hash = crypto.createHash("sha256").update(pass).digest("hex");
  const record = await claimAuthToken(TOKEN_TYPES.TERMS_ACCEPTANCE, hash);
  return record?.user_id ?? null;
}
