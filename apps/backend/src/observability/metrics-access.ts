import { createHash, timingSafeEqual } from "node:crypto";
import type { RequestHandler } from "express";
import { env } from "../config/env.js";
import { bearerToken } from "../utils/bearer-token.js";
import { HttpError, UNAUTHENTICATED_STATUS } from "../utils/http.js";

function digest(value: string): Buffer {
  return createHash("sha256").update(value).digest();
}

/**
 * Lets only the monitoring system read `/metrics` (#786). Production can't start with
 * metrics but without METRICS_TOKEN; elsewhere a missing token leaves the route open.
 */
export const requireMetricsToken: RequestHandler = (req, _res, next): void => {
  const expected = env.metricsToken;
  if (!expected) {
    next();
    return;
  }
  const presented = bearerToken(req.headers.authorization);
  // Equal-length digests: the comparison reveals neither content nor length of the token.
  if (presented && timingSafeEqual(digest(presented), digest(expected))) {
    next();
    return;
  }
  next(new HttpError(UNAUTHENTICATED_STATUS, "UNAUTHENTICATED", "Metrics token required"));
};
