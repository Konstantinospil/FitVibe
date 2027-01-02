/** As long as `openssl rand -hex 16`; shorter tokens could be guessed. */
export const METRICS_TOKEN_MIN_LENGTH = 32;

/** Refuses to start production with metrics that anyone could read (#786). */
export function assertProductionMetricsToken(enabled: boolean, token: string | undefined): void {
  if (enabled && (token?.trim().length ?? 0) < METRICS_TOKEN_MIN_LENGTH) {
    throw new Error(
      `METRICS_ENABLED=true needs a METRICS_TOKEN of at least ${METRICS_TOKEN_MIN_LENGTH} ` +
        "characters in production. Create one with: openssl rand -hex 32",
    );
  }
}
