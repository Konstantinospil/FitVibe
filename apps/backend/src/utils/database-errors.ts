/** PostgreSQL's error code for a violated unique constraint or index. */
const UNIQUE_VIOLATION = "23505";

/**
 * Whether the database refused a write because of a unique constraint or index.
 * Name the constraint when the write can violate more than one.
 */
export function isUniqueViolation(error: unknown, constraint?: string): boolean {
  if (!error || typeof error !== "object") {
    return false;
  }
  const violation = error as { code?: unknown; constraint?: unknown };
  return (
    violation.code === UNIQUE_VIOLATION &&
    (constraint === undefined || violation.constraint === constraint)
  );
}
