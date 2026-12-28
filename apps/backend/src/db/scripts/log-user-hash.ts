import { config as loadEnv } from "dotenv";

import { logUserHash } from "../../config/log-privacy.js";
import { parseEncryptionKey } from "../../utils/encryption-key.js";

/**
 * Prints the value that stands for a user in the logs, to follow up a support
 * request (ADR-077). Run it with the same TOTP_ENCRYPTION_KEY as the server:
 *
 *   pnpm --filter @fitvibe/backend logs:user-hash <user-id>
 *   docker compose exec backend node dist/db/scripts/log-user-hash.js <user-id>
 */
loadEnv({ quiet: true });

const userId = process.argv[2]?.trim();
if (!userId) {
  process.stderr.write("Usage: log-user-hash <user-id>\n");
  process.exitCode = 1;
} else if (!parseEncryptionKey(process.env.TOTP_ENCRYPTION_KEY?.trim() ?? "")) {
  process.stderr.write("TOTP_ENCRYPTION_KEY is missing or not a 32-byte key.\n");
  process.exitCode = 1;
} else {
  process.stdout.write(`${logUserHash(userId)}\n`);
}
