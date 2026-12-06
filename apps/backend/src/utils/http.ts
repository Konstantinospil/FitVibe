import type { Request, Response } from "express";

export class HttpError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "HttpError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function createHttpError(
  status: number,
  code: string,
  message: string,
  details?: unknown,
): HttpError {
  return new HttpError(status, code, message, details);
}

/**
 * Read a named Express route parameter as a scalar string.
 *
 * Express 5 types allow route parameters to be string arrays for wildcard
 * captures. FitVibe's named controller parameters are scalar, so arrays are
 * rejected instead of silently coerced.
 */
export function readRouteParam(value: string | string[], name: string): string {
  if (typeof value === "string") {
    return value;
  }

  throw new HttpError(
    400,
    "INVALID_ROUTE_PARAMETER",
    `Route parameter '${name}' must be a single value`,
  );
}

/** HTTP status, code and message of a request without a signed-in user (ADR-055). */
export const UNAUTHENTICATED_STATUS = 401;
export const UNAUTHENTICATED_CODE = "E.UNAUTHENTICATED";
export const UNAUTHENTICATED_MESSAGE = "UNAUTHENTICATED";

/** The `sub` claim of the verified access token, or null when there is none. */
function authenticatedUserId(req: Request): string | null {
  const candidate: unknown = req.user;
  if (candidate && typeof candidate === "object" && "sub" in candidate) {
    const sub = (candidate as { sub?: unknown }).sub;
    if (typeof sub === "string" && sub !== "") {
      return sub;
    }
  }
  return null;
}

/**
 * The signed-in user's id, or null after answering 401; handlers return as soon
 * as it is null. The body is the error handler's envelope, so this 401 reads the
 * same as one thrown with `requireUserId` (ADR-055).
 */
export function requireUser(req: Request, res: Response): string | null {
  const userId = authenticatedUserId(req);
  if (userId) {
    return userId;
  }
  const requestId: unknown = res.locals?.requestId;
  res.status(UNAUTHENTICATED_STATUS).json({
    error: {
      code: UNAUTHENTICATED_CODE,
      message: UNAUTHENTICATED_MESSAGE,
      ...(typeof requestId === "string" ? { requestId } : {}),
    },
  });
  return null;
}

/**
 * The signed-in user's id, or an HttpError (401) for the error handler to answer.
 * For handlers that throw rather than return early (ADR-055).
 */
export function requireUserId(req: Request): string {
  const userId = authenticatedUserId(req);
  if (!userId) {
    throw new HttpError(UNAUTHENTICATED_STATUS, UNAUTHENTICATED_CODE, UNAUTHENTICATED_MESSAGE);
  }
  return userId;
}
