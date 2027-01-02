/** Local development and tests only; production refuses it (see assertProductionDatabasePassword). */
export const LOCAL_DATABASE_PASSWORD = "fitvibe";

/** Passwords anyone can read in this repository or guess, in lower case. */
const PUBLISHED_DATABASE_PASSWORDS: ReadonlySet<string> = new Set([
  "",
  LOCAL_DATABASE_PASSWORD,
  "postgres",
  "password",
  "changeme",
  "change_me",
  // Placeholders of .env.example and, until 2.7.0, of the Kubernetes secrets template
  "your_postgres_password_here",
  "replace_with_secure_password",
]);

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

/** Refuses to start production with a missing or published database password (#785). */
export function assertProductionDatabasePassword(credentials: DatabaseCredentials): void {
  const password = effectiveDatabasePassword(credentials).trim().toLowerCase();
  if (PUBLISHED_DATABASE_PASSWORDS.has(password)) {
    throw new Error(
      "Production requires a strong database password. Set PGPASSWORD, or the password in " +
        "DATABASE_URL, to a value that is not empty and not a published default.",
    );
  }
}
