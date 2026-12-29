/** The audit record names an actor that `users` doesn't hold (yet, or any more). */
export function isMissingActorError(error: unknown): boolean {
  const candidate = error as { code?: string; detail?: string; message?: string };
  return (
    candidate.code === "23503" &&
    candidate.detail?.includes('is not present in table "users"') === true &&
    (candidate.message?.includes("audit_log") === true ||
      candidate.detail?.includes("audit_log_actor_user_id_foreign") === true)
  );
}
