import type { NextFunction, Request, Response } from "express";
import { HttpError } from "../../utils/http.js";
import { belowMinimumAge } from "../users/users.age-policy.js";

const READING_AND_DELETING = new Set(["GET", "HEAD", "OPTIONS", "DELETE"]);

/** What stays open besides: the account's security, protection from others, and contact. */
const OPEN_PATHS = [
  /^\/auth\//,
  /^\/users\/change-password$/,
  /^\/users\/me\/contacts\//,
  /^\/feed\/users\/[^/]+\/block$/,
  /^\/feed\/(?:item|comments)\/[^/]+\/report$/,
  /^\/contact$/,
  /^\/consent\/cookie-preferences$/,
];

/**
 * Pauses an account that is younger than the minimum age, which can only happen when that
 * age was raised after the account was created (ADR-080). Reading, exporting and deleting
 * stay possible. Runs after the access token was checked.
 */
export async function enforceMinimumAge(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (
      !req.user?.sub ||
      READING_AND_DELETING.has(req.method) ||
      (await belowMinimumAge(req.user.sub)) === null
    ) {
      next();
      return;
    }
    const path = req.originalUrl.split("?")[0]?.replace(/^\/api\/v1/, "") ?? "";
    if (OPEN_PATHS.some((open) => open.test(path))) {
      next();
      return;
    }
    next(new HttpError(403, "E.USER.BELOW_MINIMUM_AGE", "BELOW_MINIMUM_AGE"));
  } catch (error) {
    next(error);
  }
}
