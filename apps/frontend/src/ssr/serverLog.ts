/**
 * Log of the page server: one JSON object per line and no personal data (ADR-077).
 *
 * An address can hold IDs and one-time tokens, so only its first part is logged.
 */

import { withoutPersonalData } from "../utils/errorReporter.js";

type ServerLogLevel = "info" | "warn" | "error";

const PAGE_SEGMENT = /^\/[a-z0-9_-]*/;

/** `/reset-password?token=…` becomes `/reset-password`, `/sessions/<id>` becomes `/sessions`. */
export function loggedPageRoute(url: string): string {
  return PAGE_SEGMENT.exec(url)?.[0] ?? "other";
}

export function writeServerLog(
  level: ServerLogLevel,
  msg: string,
  fields: { route?: string; error?: unknown } = {},
): void {
  const { route, error } = fields;
  const line = JSON.stringify({
    level,
    time: new Date().toISOString(),
    ...(route === undefined ? {} : { route: loggedPageRoute(route) }),
    ...(error === undefined ? {} : { err: describeError(error) }),
    msg,
  });
  if (level === "error") {
    console.error(line);
  } else {
    console.warn(line);
  }
}

function describeError(error: unknown): { message: string; stack?: string } {
  if (!(error instanceof Error)) {
    return { message: withoutPersonalData(String(error)) };
  }
  return {
    message: withoutPersonalData(error.message),
    ...(error.stack ? { stack: withoutPersonalData(error.stack) } : {}),
  };
}
