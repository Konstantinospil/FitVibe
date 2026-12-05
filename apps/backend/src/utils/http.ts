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

/**
 * The signed-in user's id from the access token, or null after answering 401.
 * Handlers return as soon as it is null.
 */
export function requireUser(req: Request, res: Response): string | null {
  const candidate = req.user;
  if (candidate && typeof candidate === "object" && "sub" in candidate) {
    const sub = (candidate as { sub?: unknown }).sub;
    if (typeof sub === "string") {
      return sub;
    }
  }
  res.status(401).json({ error: "Unauthorized" });
  return null;
}
