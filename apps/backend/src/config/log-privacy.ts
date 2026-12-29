import { createHmac, hkdfSync, randomBytes } from "node:crypto";
import { isIPv4, isIPv6 } from "node:net";
import pino from "pino";

import { ENCRYPTION_KEY_BYTES, parseEncryptionKey } from "../utils/encryption-key.js";

/**
 * What server logs may contain about a person (ADR-077).
 *
 * Every log line passes through `cleanLogFields` and `cleanLogText`, so a caller
 * cannot leak personal data by logging the wrong object. Identifiers are hashed
 * unless their field is listed as harmless: a new field is safe by default.
 */

/** Purpose label: the log key can't be used for, or derived from, any other use of the secret. */
const LOG_KEY_PURPOSE = "fitvibe:log-user-hash:v1";
/** 64 bits: short enough to read, long enough that two athletes don't share a value. */
const LOG_HASH_HEX_CHARS = 16;
/** Deeper values are not useful in a log line and could be endless. */
const MAX_DEPTH = 8;

export const REDACTED = "[REDACTED]";

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const UUID_PATTERN = new RegExp(UUID, "gi");
const WHOLE_UUID = new RegExp(`^${UUID}$`, "i");
export const EMAIL_PATTERN = /[^\s@/'"<>()]+@[^\s@/'"<>()]+\.[a-z]{2,}/gi;
/** Query strings and fragments can carry one-time tokens (sign-up, password reset, share links). */
const URL_WITH_QUERY = /(\/[^\s?#'"<>()]*)[?#][^\s'"<>()]*/g;
/** PostgreSQL repeats what the athlete entered, for example `invalid input syntax for type date: "…"`. */
const DATABASE_INPUT_ECHO = /(invalid input (?:syntax|value)[^"\n]*)"[^"\n]*"/gi;

/** Compares `passwordHash`, `password_hash` and `PASSWORD-HASH` alike. */
const fieldKey = (name: string): string => name.replace(/[-_]/g, "").toLowerCase();
const fieldKeys = (...names: string[]): ReadonlySet<string> => new Set(names.map(fieldKey));

const WITHHELD_FIELDS = fieldKeys(
  // Secrets
  "authorization",
  "cookie",
  "set-cookie",
  "password",
  "currentPassword",
  "newPassword",
  "confirmPassword",
  "passwordConfirmation",
  "passwordHash",
  "token",
  "accessToken",
  "refreshToken",
  "resetToken",
  "secret",
  // Who someone is, and names they gave their files
  "email",
  "to",
  "alias",
  "username",
  "displayName",
  "firstName",
  "lastName",
  "phone",
  "filename",
  "originalname",
  "forwardedFor",
  // PostgreSQL error fields that quote stored rows
  "detail",
  "where",
  "internalQuery",
  "bindings",
  "parameters",
);

const USER_ID_FIELD = /^(user|.*_user|.*User|owner|.*_owner|.*Owner)(_id|Id)$/;

/** Identifiers of requests, jobs and records that say nothing about a person by themselves. */
const HARMLESS_ID_FIELDS = fieldKeys(
  "requestId",
  "traceId",
  "sessionId",
  "planId",
  "exerciseId",
  "photoId",
  "fastId",
  "auditOutboxId",
);

const NETWORK_ADDRESS_FIELDS = fieldKeys("ip", "remoteAddress");

let logKey: Buffer | undefined;

/**
 * The key is derived from the existing 2FA secret, so no further secret has to be
 * deployed. Without one, a random key is used: hashes then differ after a restart,
 * but a raw identifier is never written.
 *
 * Reads the environment directly because maintenance scripts log without the full
 * server configuration.
 */
function resolveLogKey(): Buffer {
  if (!logKey) {
    const secret = parseEncryptionKey(process.env.TOTP_ENCRYPTION_KEY?.trim() ?? "");
    logKey = secret
      ? Buffer.from(hkdfSync("sha256", secret, "", LOG_KEY_PURPOSE, ENCRYPTION_KEY_BYTES))
      : randomBytes(ENCRYPTION_KEY_BYTES);
  }
  return logKey;
}

/** The value that stands for a user in the logs. It can't be turned back into the ID. */
export function logUserHash(userId: string): string {
  return createHmac("sha256", resolveLogKey())
    .update(userId.toLowerCase())
    .digest("hex")
    .slice(0, LOG_HASH_HEX_CHARS);
}

/** Keeps the network and drops the device: 203.0.113.0, 2001:db8::. */
export function shortenIpAddress(address: string): string {
  const mapped = address.replace(/^::ffff:/i, "");
  if (isIPv4(mapped)) {
    return mapped.replace(/\d+$/, "0");
  }
  if (isIPv6(address)) {
    const network = /^[0-9a-f]+:[0-9a-f]+/i.exec(address)?.[0];
    return network ? `${network}::` : "::";
  }
  return REDACTED;
}

/** Removes personal data from free text such as error messages, stack traces and paths. */
export function cleanLogText(text: string): string {
  return text
    .replace(URL_WITH_QUERY, "$1")
    .replace(EMAIL_PATTERN, "[email]")
    .replace(DATABASE_INPUT_ECHO, '$1"[value]"')
    .replace(UUID_PATTERN, (id) => `[id:${logUserHash(id)}]`);
}

function cleanField(name: string, value: unknown, depth: number, seen: WeakSet<object>): unknown {
  const key = fieldKey(name);
  if (value === undefined || value === null) {
    return value;
  }
  if (WITHHELD_FIELDS.has(key)) {
    return REDACTED;
  }
  if (typeof value === "string") {
    if (NETWORK_ADDRESS_FIELDS.has(key)) {
      return shortenIpAddress(value);
    }
    if (HARMLESS_ID_FIELDS.has(key) && WHOLE_UUID.test(value)) {
      return value;
    }
  }
  return cleanValue(value, depth, seen);
}

function cleanValue(value: unknown, depth: number, seen: WeakSet<object>): unknown {
  if (typeof value === "string") {
    return cleanLogText(value);
  }
  if (typeof value !== "object" || value === null || value instanceof Date) {
    return value;
  }
  if (Buffer.isBuffer(value)) {
    return "[binary]";
  }
  if (depth >= MAX_DEPTH || seen.has(value)) {
    return "[omitted]";
  }

  seen.add(value);
  const cleaned = Array.isArray(value)
    ? value.map((item) => cleanValue(item, depth + 1, seen))
    : cleanObject(value, depth + 1, seen);
  // Only a loop is left out; the same object may appear twice side by side.
  seen.delete(value);
  return cleaned;
}

function cleanObject(source: object, depth: number, seen: WeakSet<object>): object {
  const fields = source instanceof Error ? pino.stdSerializers.err(source) : source;
  return Object.fromEntries(
    Object.entries(fields).map(([name, value]: [string, unknown]) =>
      USER_ID_FIELD.test(name) && typeof value === "string"
        ? [name.replace(/(_i|I)d$/, (id) => (id === "Id" ? "Hash" : "_hash")), logUserHash(value)]
        : [name, cleanField(name, value, depth, seen)],
    ),
  );
}

/** A copy of the logged fields without personal data; the original is not changed. */
export function cleanLogFields(fields: object): object {
  return cleanObject(fields, 0, new WeakSet([fields]));
}
