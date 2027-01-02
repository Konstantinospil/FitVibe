import { parseBoolean } from "../utils/boolean-env.js";
import { parseEncryptionKey } from "../utils/encryption-key.js";
import { requireSeedAdminPassword } from "../modules/auth/seed-admin-password.js";
import {
  assertProductionDatabasePassword,
  DATABASE_PASSWORD_MIN_LENGTH,
} from "./database-password.js";
import { assertProductionMetricsToken, METRICS_TOKEN_MIN_LENGTH } from "./metrics-token.js";

type Environment = Record<string, string | undefined>;

export interface SettingProblem {
  /** The name in the server's .env. */
  setting: string;
  message: string;
}

/** Runs a check that the server itself uses at start-up, and turns its error into a message. */
function failure(check: () => unknown): string | undefined {
  try {
    check();
    return undefined;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

function webProtocol(value: string | undefined): string | undefined {
  const protocol = value && URL.canParse(value) ? new URL(value).protocol : undefined;
  return protocol === "http:" || protocol === "https:" ? protocol : undefined;
}

/**
 * Everything that is wrong with the settings of a production server, at once. The server stops
 * at the first problem; the setup wizard has to ask for all of them (ADR-090).
 */
export function findSettingProblems(
  environment: Environment,
  { newDatabase }: { newDatabase: boolean },
): SettingProblem[] {
  const emailEnabled = parseBoolean(environment.EMAIL_ENABLED, false);
  const protocol = webProtocol(environment.FRONTEND_URL);
  const checks: [setting: string, message: string | undefined | false][] = [
    // The stack passes POSTGRES_PASSWORD to the backend as PGPASSWORD
    [
      "POSTGRES_PASSWORD",
      failure(() => assertProductionDatabasePassword(environment)) &&
        `The database password needs at least ${DATABASE_PASSWORD_MIN_LENGTH} characters.`,
    ],
    [
      "TOTP_ENCRYPTION_KEY",
      !parseEncryptionKey(environment.TOTP_ENCRYPTION_KEY?.trim() ?? "") &&
        "Two-factor sign-in needs a 32-byte key as 64 hex characters or base64.",
    ],
    [
      "METRICS_TOKEN",
      failure(() =>
        assertProductionMetricsToken(
          parseBoolean(environment.METRICS_ENABLED, false),
          environment.METRICS_TOKEN,
        ),
      ) && `METRICS_ENABLED=true needs a token of at least ${METRICS_TOKEN_MIN_LENGTH} characters.`,
    ],
    [
      "ADMIN_PASSWORD",
      newDatabase && failure(() => requireSeedAdminPassword(environment.ADMIN_PASSWORD)),
    ],
    ["FRONTEND_URL", !protocol && "The address athletes open, starting with http:// or https://."],
    [
      "COOKIE_SECURE",
      protocol === "http:" &&
        parseBoolean(environment.COOKIE_SECURE, true) &&
        "Browsers keep secure cookies only over https, so nobody could sign in. Use false only on a private network.",
    ],
    [
      "SMTP_USER",
      emailEnabled && !environment.SMTP_USER?.trim() && "The mail server needs a user name.",
    ],
    ["SMTP_PASS", emailEnabled && !environment.SMTP_PASS && "The mail server needs a password."],
  ];
  return checks.flatMap(([setting, message]) => (message ? [{ setting, message }] : []));
}
