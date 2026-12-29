import crypto from "crypto";
import type { NextFunction, Request, Response } from "express";
import {
  startRegistration as doStartRegistration,
  getRegistrationIntent as doGetRegistrationIntent,
  completeRegistration as doCompleteRegistration,
  login as doLogin,
  verify2FALogin as doVerify2FALogin,
  refresh as doRefresh,
  logout as doLogout,
  verifyEmail as doVerifyEmail,
  resendVerificationEmail as doResendVerificationEmail,
  requestPasswordReset,
  resetPassword as doResetPassword,
  listSessions as doListSessions,
  revokeSessions as doRevokeSessions,
  acceptTerms as doAcceptTerms,
  revokeTerms as doRevokeTerms,
  acceptPrivacyPolicy as doAcceptPrivacyPolicy,
  revokePrivacyPolicy as doRevokePrivacyPolicy,
  getLegalDocumentsStatus as doGetLegalDocumentsStatus,
  getLegalDocumentVersions as doGetLegalDocumentVersions,
} from "./auth.service.js";
import { env, JWKS } from "../../config/env.js";
import {
  StartRegistrationSchema,
  RegistrationIntentSchema,
  CompleteRegistrationSchema,
  LoginSchema,
  Verify2FALoginSchema,
  ForgotPasswordSchema,
  ResetPasswordSchema,
  RevokeSessionsSchema,
  AcceptTermsSchema,
  AcceptPrivacyPolicySchema,
  ResendVerificationSchema,
} from "./auth.schemas.js";
import type { z } from "zod";
import type { LoginContext } from "./auth.types.js";
import { AUTH_SECURITY_POLICY } from "../../config/security-policy.js";
import { HttpError } from "../../utils/http.js";
import { redeemTermsPass, TERMS_PASS_TTL_SECONDS, TermsOutdatedError } from "./auth.legal-gate.js";
import {
  accessTokenTtlForRole,
  refreshTokenTtlForRole,
  verifyAccess,
} from "./auth.session-tokens.js";
import { handleIdempotentRequest } from "../common/idempotency.helpers.js";
import { extractClientIp } from "../../utils/ip-extractor.js";
import { prepareRegistrationAvatar } from "./auth.registration-avatar.service.js";
import { getRegistrationOptions } from "./auth.registration-options.service.js";
import { hashRegistrationEmail } from "./auth.registration-email.js";

/** Express takes a cookie's age in milliseconds; token lifetimes are in seconds. */
const MS_PER_SECOND = 1000;

function authCookieOptions(maxAge?: number) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: env.COOKIE_SECURE,
    path: "/",
    ...(env.COOKIE_DOMAIN ? { domain: env.COOKIE_DOMAIN } : {}),
    ...(maxAge !== undefined ? { maxAge } : {}),
  };
}

function setRefreshCookie(res: Response, token: string, role: string) {
  res.cookie(
    env.REFRESH_COOKIE_NAME,
    token,
    authCookieOptions(refreshTokenTtlForRole(role) * MS_PER_SECOND),
  );
}

function setAccessCookie(res: Response, token: string, ttlSeconds: number) {
  res.cookie(env.ACCESS_COOKIE_NAME, token, authCookieOptions(ttlSeconds * MS_PER_SECOND));
}

function clearAuthCookies(res: Response) {
  const options = authCookieOptions();
  res.clearCookie(env.REFRESH_COOKIE_NAME, options);
  res.clearCookie(env.ACCESS_COOKIE_NAME, options);
}

const TERMS_PASS_COOKIE = AUTH_SECURITY_POLICY.termsAcceptance.cookieName;

/** Only the terms routes receive the pass. */
function termsPassCookieOptions(maxAge?: number) {
  return { ...authCookieOptions(maxAge), path: "/api/v1/auth/terms" };
}

/** Passes the error on. If only the terms are missing, the answer also lets the person accept them. */
async function refuseSignIn(error: unknown, res: Response, next: NextFunction): Promise<void> {
  if (error instanceof TermsOutdatedError) {
    try {
      const pass = await error.issuePass();
      res.cookie(
        TERMS_PASS_COOKIE,
        pass,
        termsPassCookieOptions(TERMS_PASS_TTL_SECONDS * MS_PER_SECOND),
      );
    } catch (passError) {
      next(passError);
      return;
    }
  }
  next(error);
}

function bearerToken(header?: string): string | null {
  if (!header || typeof header !== "string") {
    return null;
  }
  const [scheme, value] = header.split(" ");
  if (!value || scheme.toLowerCase() !== "bearer") {
    return null;
  }
  return value;
}

function currentSessionId(req: Request): string | null {
  const token =
    (req.cookies?.[env.ACCESS_COOKIE_NAME] as string | undefined) ??
    bearerToken(req.headers.authorization ?? undefined);
  if (!token) {
    return null;
  }
  try {
    const decoded = verifyAccess(token);
    return typeof decoded.sid === "string" ? decoded.sid : null;
  } catch {
    return null;
  }
}

function buildAuthContext(req: Request, res: Response): LoginContext {
  const clientIp = extractClientIp(req);
  return {
    userAgent: req.get("user-agent") ?? null,
    // PostgreSQL inet columns accept real IP addresses or NULL, never sentinel strings.
    ip: clientIp === "unknown" ? null : clientIp,
    requestId: req.requestId ?? res.locals.requestId ?? null,
  };
}

function getAuthenticatedUser(req: Request): { sub?: string; sid?: string; role?: string } | null {
  return req.user ?? null;
}

type CompleteRegistrationInput = z.infer<typeof CompleteRegistrationSchema>;

/** Identical for every address, registered or not (ADR-039). */
export const PASSWORD_RESET_REQUESTED_MESSAGE =
  "If the email is registered, a reset link will be sent shortly.";

/** Identical for every address, registered or not (ADR-039). */
export const REGISTRATION_STARTED_MESSAGE =
  "If this address can be used to create an account, we have sent it an email with the next step.";
type LoginInput = z.infer<typeof LoginSchema>;
type ForgotPasswordInput = z.infer<typeof ForgotPasswordSchema>;
type ResetPasswordInput = z.infer<typeof ResetPasswordSchema>;

export async function registrationOptions(
  _req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    res.status(200).json(await getRegistrationOptions());
  } catch (error) {
    next(error);
  }
}

/**
 * POST /auth/register — step 1 of email-first registration (ADR-039).
 * Only queues work; the response is the same whatever the address.
 */
export async function register(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const payload = StartRegistrationSchema.parse(req.body);
    const scopeUserId = `anon:registration:${hashRegistrationEmail(payload.email)}`;
    const execute = async (): Promise<Record<string, unknown>> => {
      await doStartRegistration(payload);
      return { message: REGISTRATION_STARTED_MESSAGE };
    };

    const handled = await handleIdempotentRequest(req, res, scopeUserId, payload, async () => ({
      status: 202,
      body: await execute(),
    }));
    if (!handled) {
      res.status(202).json(await execute());
    }
  } catch (error) {
    next(error);
  }
}

/** POST /auth/register/intent — which address does this link finish? */
export async function registrationIntent(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const { token } = RegistrationIntentSchema.parse(req.body);
    res.status(200).json(await doGetRegistrationIntent(token));
  } catch (error) {
    next(error);
  }
}

/** POST /auth/register/complete — step 2, for the holder of the link. */
export async function completeRegistration(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const payload: CompleteRegistrationInput = CompleteRegistrationSchema.parse(req.body);
    const preparedAvatar = req.file ? await prepareRegistrationAvatar(req.file) : undefined;
    const scopeUserId = `anon:registration-complete:${crypto
      .createHash("sha256")
      .update(payload.token)
      .digest("hex")}`;

    const execute = async (): Promise<Record<string, unknown>> => {
      const { user, passwordWarning } = preparedAvatar
        ? await doCompleteRegistration(payload, preparedAvatar)
        : await doCompleteRegistration(payload);
      return { user, ...(passwordWarning ? { passwordWarning } : {}) };
    };

    const idempotencyPayload = {
      ...payload,
      avatar: req.file
        ? { filename: req.file.originalname, mimetype: req.file.mimetype, size: req.file.size }
        : null,
    };
    const handled = await handleIdempotentRequest(
      req,
      res,
      scopeUserId,
      idempotencyPayload,
      async () => ({ status: 201, body: await execute() }),
    );
    if (!handled) {
      res.status(201).json(await execute());
    }
  } catch (error) {
    next(error);
  }
}

export async function verifyEmail(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    // Prefer body token over query token for security (query params may be logged)
    const bodyToken =
      req.body && typeof req.body === "object" && "token" in req.body
        ? (req.body as Record<string, unknown>).token
        : undefined;
    const queryToken = typeof req.query.token === "string" ? req.query.token : undefined;
    // Only use query token if body token is not provided (backward compatibility)
    const token = typeof bodyToken === "string" ? bodyToken : queryToken;

    // SECURITY: Validate token before any use - reject invalid tokens immediately
    // This prevents user-controlled input from bypassing security checks
    if (!token || typeof token !== "string" || token.length === 0) {
      throw new HttpError(400, "AUTH_INVALID_TOKEN", "AUTH_INVALID_TOKEN");
    }
    // Validate token format (basic sanity check) - reject tokens that are too long
    // This prevents potential DoS or injection attacks
    if (token.length > 500) {
      throw new HttpError(400, "AUTH_INVALID_TOKEN", "Token format invalid");
    }
    // Additional validation: ensure token contains only expected characters
    // Verification tokens are typically base64url encoded UUIDs or similar
    if (!/^[A-Za-z0-9_-]+$/.test(token)) {
      throw new HttpError(400, "AUTH_INVALID_TOKEN", "Token format invalid");
    }

    // Token is now validated - safe to use
    const user = await doVerifyEmail(token);
    res.json({ user });
    return;
  } catch (error) {
    next(error);
  }
}

export async function resendVerificationEmail(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const payload: z.infer<typeof ResendVerificationSchema> = ResendVerificationSchema.parse(
      req.body,
    );
    await doResendVerificationEmail(payload.email);
    // Always return success to prevent user enumeration
    res.status(200).json({
      message:
        "If the email is registered and pending verification, a verification link will be sent shortly.",
    });
    return;
  } catch (error) {
    next(error);
  }
}

export async function login(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const credentials: LoginInput = LoginSchema.parse(req.body);
    const context = buildAuthContext(req, res);
    const result = await doLogin(credentials, context);

    // Check if 2FA is required
    if (result.requires2FA) {
      res.json({
        requires2FA: true,
        pendingSessionId: result.pendingSessionId,
      });
      return;
    }

    // Normal login flow (no 2FA)
    // SECURITY: Tokens are ONLY set in HttpOnly cookies, never exposed to JavaScript
    setAccessCookie(res, result.tokens.accessToken, result.tokens.accessExpiresIn);
    setRefreshCookie(res, result.tokens.refreshToken, result.user.role);

    // In non-production environments, also return tokens in JSON for testing/debugging
    const response: {
      requires2FA: false;
      user: typeof result.user;
      session: typeof result.session;
      tokens?: typeof result.tokens;
    } = {
      requires2FA: false,
      user: result.user,
      session: result.session,
    };

    if (!env.isProduction) {
      response.tokens = result.tokens;
    }

    res.json(response);
    return;
  } catch (error) {
    await refuseSignIn(error, res, next);
  }
}

export async function verify2FALogin(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const payload = Verify2FALoginSchema.parse(req.body);
    const context = buildAuthContext(req, res);
    const { user, tokens, session } = await doVerify2FALogin(
      payload.pendingSessionId,
      payload.code,
      context,
    );

    // SECURITY: Tokens are ONLY set in HttpOnly cookies, never exposed to JavaScript
    setAccessCookie(res, tokens.accessToken, tokens.accessExpiresIn);
    setRefreshCookie(res, tokens.refreshToken, user.role);

    // In non-production environments, also return tokens in JSON for testing/debugging
    const response: {
      user: typeof user;
      session: typeof session;
      tokens?: typeof tokens;
    } = {
      user,
      session,
    };

    if (!env.isProduction) {
      response.tokens = tokens;
    }

    res.json(response);
    return;
  } catch (error) {
    await refuseSignIn(error, res, next);
  }
}

export async function refresh(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const token = req.cookies?.[env.REFRESH_COOKIE_NAME] as string | undefined;

    // SECURITY: Validate token before any use - reject invalid tokens immediately
    // This prevents user-controlled input from bypassing security checks
    if (!token || typeof token !== "string" || token.length === 0) {
      throw new HttpError(401, "UNAUTHENTICATED", "UNAUTHENTICATED");
    }
    // Validate token format (basic sanity check to prevent injection)
    // JWT tokens have a maximum practical length, reject excessively long tokens
    if (token.length > 1000) {
      throw new HttpError(401, "UNAUTHENTICATED", "Invalid token format");
    }
    // Additional validation: ensure token contains only expected characters
    // JWT tokens are base64url encoded (A-Za-z0-9_-) with dots as separators
    if (!/^[A-Za-z0-9_.-]+$/.test(token)) {
      throw new HttpError(401, "UNAUTHENTICATED", "Invalid token format");
    }

    // Token is now validated - safe to use
    const context = buildAuthContext(req, res);
    const { user, newRefresh, accessToken } = await doRefresh(token, context);
    setRefreshCookie(res, newRefresh, user.role);
    setAccessCookie(res, accessToken, accessTokenTtlForRole(user.role));
    res.json({ user });
    return;
  } catch (error) {
    await refuseSignIn(error, res, next);
  }
}

export async function logout(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const token = req.cookies?.[env.REFRESH_COOKIE_NAME] as string | undefined;
    const context = buildAuthContext(req, res);
    await doLogout(token, context);
    clearAuthCookies(res);
    res.status(204).send();
    return;
  } catch (error) {
    next(error);
  }
}

export async function forgotPassword(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const payload: ForgotPasswordInput = ForgotPasswordSchema.parse(req.body);
    const scopeUserId = `anon:${payload.email}`;

    const execute = async (): Promise<Record<string, unknown>> => {
      // The reset link reaches only the mailbox, in every environment (ADR-039).
      await requestPasswordReset(payload.email);
      return { message: PASSWORD_RESET_REQUESTED_MESSAGE };
    };

    const handled = await handleIdempotentRequest(req, res, scopeUserId, payload, async () => ({
      status: 202,
      body: await execute(),
    }));

    if (!handled) {
      res.status(202).json(await execute());
    }
  } catch (error) {
    next(error);
  }
}

export async function resetPassword(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const payload: ResetPasswordInput = ResetPasswordSchema.parse(req.body);

    // SECURITY: Idempotency is NOT supported for password reset endpoints
    // because there is no safe way to scope the userId for unauthenticated requests.
    // Using user-controlled data (token) as userId scope would create a security vulnerability
    // where attackers could manipulate scoping to bypass checks or access cached responses.
    // Password resets are one-time operations where the risk of duplicate requests is minimal.

    const { passwordWarning } = await doResetPassword(payload.token, payload.newPassword);
    clearAuthCookies(res);
    res.status(200).json(passwordWarning ? { passwordWarning } : {});
    return;
  } catch (error) {
    next(error);
  }
}

export async function listSessions(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const authUser = getAuthenticatedUser(req);
    const userId = authUser?.sub;
    if (!userId) {
      throw new HttpError(401, "UNAUTHENTICATED", "UNAUTHENTICATED");
    }
    const sessionId = authUser?.sid ?? currentSessionId(req);
    const sessions = await doListSessions(userId, sessionId ?? null);
    res.json({ sessions });
    return;
  } catch (error) {
    next(error);
  }
}

export async function revokeSessions(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const authUser = getAuthenticatedUser(req);
    const userId = authUser?.sub;
    if (!userId) {
      throw new HttpError(401, "UNAUTHENTICATED", "UNAUTHENTICATED");
    }
    const payload = RevokeSessionsSchema.parse(req.body ?? {});
    const sessionId = authUser?.sid ?? currentSessionId(req);
    if (payload.revokeOthers && !sessionId) {
      throw new HttpError(
        400,
        "AUTH_SESSION_UNKNOWN",
        "Current session is required to revoke others",
      );
    }
    const context = buildAuthContext(req, res);
    const result = await doRevokeSessions(userId, {
      sessionId: payload.sessionId ?? undefined,
      revokeAll: payload.revokeAll ?? false,
      revokeOthers: payload.revokeOthers ?? false,
      currentSessionId: sessionId,
      context,
    });

    // Check if we're revoking the current session
    // This happens when:
    // 1. revokeAll is true, OR
    // 2. A specific sessionId is provided and it matches the current session
    const isRevokingCurrentSession =
      payload.revokeAll === true ||
      (payload.sessionId !== undefined &&
        payload.sessionId !== null &&
        sessionId !== null &&
        String(payload.sessionId) === String(sessionId));

    if (isRevokingCurrentSession) {
      clearAuthCookies(res);
      res.status(204).send();
      return;
    }

    res.json({ revoked: result.revoked });
    return;
  } catch (error) {
    next(error);
  }
}

/**
 * Accepts the current terms, for a signed-in person or with the pass of a refused
 * sign-in. The pass doesn't sign anyone in: they sign in again afterwards (ADR-078).
 */
export async function acceptTerms(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const pass = req.cookies?.[TERMS_PASS_COOKIE] as string | undefined;
    const signedInUserId = getAuthenticatedUser(req)?.sub;
    if (!signedInUserId && !pass) {
      throw new HttpError(401, "UNAUTHENTICATED", "UNAUTHENTICATED");
    }
    AcceptTermsSchema.parse(req.body); // Validate the payload before a pass is used up
    const userId = signedInUserId ?? (pass ? await redeemTermsPass(pass) : null);
    if (!userId) {
      throw new HttpError(401, "UNAUTHENTICATED", "UNAUTHENTICATED");
    }
    await doAcceptTerms(userId);
    if (pass) {
      res.clearCookie(TERMS_PASS_COOKIE, termsPassCookieOptions());
    }
    res.status(200).json({ message: "Terms accepted successfully" });
    return;
  } catch (error) {
    next(error);
  }
}

export async function revokeTerms(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const authUser = getAuthenticatedUser(req);
    const userId = authUser?.sub;
    if (!userId) {
      throw new HttpError(401, "UNAUTHENTICATED", "UNAUTHENTICATED");
    }
    await doRevokeTerms(userId);
    res.status(200).json({ message: "Terms consent revoked" });
    return;
  } catch (error) {
    next(error);
  }
}

export async function acceptPrivacyPolicy(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const authUser = getAuthenticatedUser(req);
    const userId = authUser?.sub;
    if (!userId) {
      throw new HttpError(401, "UNAUTHENTICATED", "UNAUTHENTICATED");
    }
    AcceptPrivacyPolicySchema.parse(req.body);
    await doAcceptPrivacyPolicy(userId);
    res.status(200).json({ message: "Privacy policy acknowledged successfully" });
    return;
  } catch (error) {
    next(error);
  }
}

export async function revokePrivacyPolicy(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const authUser = getAuthenticatedUser(req);
    const userId = authUser?.sub;
    if (!userId) {
      throw new HttpError(401, "UNAUTHENTICATED", "UNAUTHENTICATED");
    }
    await doRevokePrivacyPolicy(userId);
    res.status(200).json({ message: "Privacy policy acknowledgement revoked" });
    return;
  } catch (error) {
    next(error);
  }
}

export async function getLegalDocumentsStatus(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const authUser = getAuthenticatedUser(req);
    const userId = authUser?.sub;
    if (!userId) {
      throw new HttpError(401, "UNAUTHENTICATED", "UNAUTHENTICATED");
    }
    const status = await doGetLegalDocumentsStatus(userId);
    res.status(200).json(status);
    return;
  } catch (error) {
    next(error);
  }
}

export async function getLegalDocumentVersions(
  _req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    res.status(200).json(await doGetLegalDocumentVersions());
    return;
  } catch (error) {
    next(error);
  }
}

export function jwksHandler(_req: Request, res: Response) {
  res.json(JWKS);
}
