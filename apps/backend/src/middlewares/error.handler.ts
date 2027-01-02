import type { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";
import multer from "multer";
import { env } from "../config/env.js";
import { logger } from "../config/logger.js";
import { HttpError } from "../utils/http.js";
import { requestRoute } from "../utils/request-route.js";

type GenericError = Error & {
  status?: number;
  code?: string;
  details?: Record<string, unknown>;
};

const INTERNAL_ERROR_STATUS = 500;
const INTERNAL_ERROR_CODE = "INTERNAL_SERVER_ERROR";
const INTERNAL_ERROR_MESSAGE = "Internal server error";

/** Errors whose texts were written for clients; any other may carry SQL, names or paths. */
function isClientSafe(err: unknown): boolean {
  return (
    err instanceof HttpError ||
    err instanceof ZodError ||
    err instanceof multer.MulterError ||
    (err instanceof Error && "flatten" in err)
  );
}

/**
 * What the client may see. In production an unexpected error keeps only its status: a driver's
 * message, code and details would describe the database (#787). The log has them all.
 */
function clientError(err: unknown, normalized: HttpError): HttpError {
  if (!env.isProduction || isClientSafe(err)) {
    return normalized;
  }
  if (normalized.status >= INTERNAL_ERROR_STATUS) {
    return new HttpError(normalized.status, INTERNAL_ERROR_CODE, INTERNAL_ERROR_MESSAGE);
  }
  return new HttpError(normalized.status, normalized.code, normalized.code);
}

function normalizeError(err: unknown): HttpError {
  if (err instanceof HttpError) {
    return err;
  }

  // Handle Multer errors (file upload errors)
  if (err instanceof multer.MulterError) {
    if (err.code === "LIMIT_FILE_SIZE") {
      return new HttpError(413, "E.UPLOAD.FILE_TOO_LARGE", "File size exceeds the allowed limit");
    }
    if (err.code === "LIMIT_FILE_COUNT") {
      return new HttpError(400, "E.UPLOAD.TOO_MANY_FILES", "Too many files uploaded");
    }
    if (err.code === "LIMIT_UNEXPECTED_FILE") {
      return new HttpError(400, "E.UPLOAD.UNEXPECTED_FILE", "Unexpected file field");
    }
    // Generic Multer error
    return new HttpError(400, "E.UPLOAD.ERROR", err.message || "File upload error");
  }

  if (err instanceof ZodError) {
    return new HttpError(400, "VALIDATION_ERROR", "VALIDATION_ERROR", err.flatten());
  }

  if (
    err instanceof Error &&
    "flatten" in err &&
    typeof (err as { flatten: () => unknown }).flatten === "function"
  ) {
    const flattenResult = (err as { flatten: () => unknown }).flatten();
    return new HttpError(400, "VALIDATION_ERROR", "VALIDATION_ERROR", flattenResult);
  }

  if (err instanceof Error) {
    const status = (err as GenericError).status ?? 500;
    const code =
      (err as GenericError).code ??
      (status === 400
        ? "BAD_REQUEST"
        : status === 401
          ? "UNAUTHENTICATED"
          : status === 403
            ? "FORBIDDEN"
            : status === 404
              ? "NOT_FOUND"
              : status === 429
                ? "RATE_LIMITED"
                : "INTERNAL_SERVER_ERROR");

    const normalized = new HttpError(status, code, err.message || "INTERNAL_SERVER_ERROR");
    if ((err as GenericError).details) {
      normalized.details = (err as GenericError).details;
    }
    return normalized;
  }

  return new HttpError(500, "INTERNAL_SERVER_ERROR", "INTERNAL_SERVER_ERROR");
}

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction) {
  const normalized = normalizeError(err);
  const requestId = typeof res.locals.requestId === "string" ? res.locals.requestId : undefined;

  // Extract user ID from request
  const userId =
    req.user && typeof req.user === "object" && "sub" in req.user
      ? (req.user as { sub?: unknown }).sub
      : undefined;

  // Safely extract body keys for logging (avoid logging sensitive data)
  const bodyKeys =
    req.method !== "GET" &&
    req.method !== "HEAD" &&
    req.body &&
    typeof req.body === "object" &&
    !Array.isArray(req.body)
      ? Object.keys(req.body as Record<string, unknown>).length > 0
        ? { keys: Object.keys(req.body as Record<string, unknown>) }
        : undefined
      : undefined;

  logger.error(
    {
      err,
      status: normalized.status,
      code: normalized.code,
      requestId,
      route: requestRoute(req),
      method: req.method,
      userId: typeof userId === "string" ? userId : undefined,
      ip: req.ip,
      userAgent: req.get("user-agent"),
      ...(bodyKeys ? { body: bodyKeys } : {}),
    },
    "Request failed",
  );

  const visible = clientError(err, normalized);
  res.status(visible.status).json({
    error: {
      code: visible.code,
      message: visible.message,
      ...(visible.details ? { details: visible.details } : {}),
      requestId,
    },
  });
}
