/**
 * Shortest database password production accepts. The placeholders in this repository are shorter;
 * infra/kubernetes/generate-secrets.sh creates longer ones.
 */
export const DATABASE_PASSWORD_MIN_LENGTH = 16;

interface DatabaseCredentials {
  DATABASE_URL?: string;
  PGPASSWORD?: string;
}

/** The password the connection really uses: DATABASE_URL wins, and pg fills its gaps from PGPASSWORD. */
function effectiveDatabasePassword({ DATABASE_URL, PGPASSWORD }: DatabaseCredentials): string {
  if (DATABASE_URL) {
    try {
      const fromUrl = decodeURIComponent(new URL(DATABASE_URL).password);
      if (fromUrl) {
        return fromUrl;
      }
    } catch {
      // Not a readable URL, so it proves no password. Never repeat it in an error message.
      return "";
    }
  }
  return PGPASSWORD ?? "";
}

/** Refuses to start production with a missing or short database password (#785). */
export function assertProductionDatabasePassword(credentials: DatabaseCredentials): void {
  if (effectiveDatabasePassword(credentials).trim().length < DATABASE_PASSWORD_MIN_LENGTH) {
    throw new Error(
      `Production requires a database password of at least ${DATABASE_PASSWORD_MIN_LENGTH} ` +
        "characters. Set PGPASSWORD, or the password in DATABASE_URL. " +
        "Create one with: openssl rand -hex 32",
    );
  }
}
