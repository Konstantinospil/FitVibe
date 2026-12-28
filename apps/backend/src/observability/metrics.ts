import type { NextFunction, Request, Response } from "express";
import client from "prom-client";
import { env } from "../config/env.js";
import { logger } from "../config/logger.js";
import { requestRoute } from "../utils/request-route.js";

const register = new client.Registry();

// Store the default metrics collector so we can stop it during tests
// collectDefaultMetrics may return a stop function or void depending on version/options
let defaultMetricsCollector: (() => void) | null = null;

// Only collect default metrics if NOT in test environment
// This prevents timers from being created in the first place
// Check NODE_ENV at module load time - jest.setup.ts sets this before any imports
if (process.env.NODE_ENV !== "test") {
  const result = client.collectDefaultMetrics({ register });
  // Only store if it returns a function (some versions return void)
  if (typeof result === "function") {
    defaultMetricsCollector = result;
  }
}

const httpRequestDuration = new client.Histogram({
  name: "http_request_duration_seconds",
  help: "Duration of HTTP requests in seconds",
  labelNames: ["method", "route", "status_code"],
  buckets: [0.05, 0.1, 0.2, 0.5, 1, 2, 5],
});

const httpRequestsTotal = new client.Counter({
  name: "http_requests_total",
  help: "Total number of HTTP requests",
  labelNames: ["method", "route", "status_code"],
});

const refreshReuseCounter = new client.Counter({
  name: "jwt_refresh_reuse_total",
  help: "Number of refresh token reuse incidents that triggered session family revocation",
});

// Security counters intentionally contain NO user ID, email, token, IP or session labels.
// Fixed enumerations bound cardinality and avoid exporting sensitive identifiers.
const failedLoginCounter = new client.Counter({
  name: "auth_failed_login_total",
  help: "Failed credential verification attempts, including unknown identifiers",
});

const blockedLoginCounter = new client.Counter({
  name: "auth_login_blocked_total",
  help: "Authentication attempts blocked by an existing account or IP lockout",
  labelNames: ["scope"],
});

const successfulLoginCounter = new client.Counter({
  name: "auth_login_success_total",
  help: "Completed login sessions by authentication method",
  labelNames: ["factor"],
});

const passwordResetCounter = new client.Counter({
  name: "auth_password_reset_total",
  help: "Password reset requests and completion outcomes",
  labelNames: ["outcome"],
});

const mfaEventCounter = new client.Counter({
  name: "auth_mfa_events_total",
  help: "MFA enrollment, disablement and login outcomes",
  labelNames: ["event"],
});

// The security owner configures the threshold. Both series have no identity
// labels. The second gauge is zero when the policy value has not been approved.
const accountsOverLockoutThreshold = new client.Gauge({
  name: "auth_accounts_exceeding_lockout_threshold",
  help: "Number of accounts exceeding the approved count of distinct lockouts in ten minutes",
});
const accountLockoutMonitorConfigured = new client.Gauge({
  name: "auth_account_lockout_monitor_configured",
  help: "Whether an approved per-account lockout alert threshold is configured",
});

const pointsAwardedCounter = new client.Counter({
  name: "points_awarded_total",
  help: "Total points awarded grouped by rule",
  labelNames: ["rule"],
});

// Browser error reports (ADR-040). One bounded label: the report kind.
const clientErrorReportsCounter = new client.Counter({
  name: "frontend_client_errors_total",
  help: "Errors reported by browsers, grouped by kind",
  labelNames: ["kind"],
});

// Counted for each scrape: only one replica runs the replay (ADR-037), but all are scraped.
const auditOutboxBacklog = new client.Gauge({
  name: "audit_outbox_backlog",
  help: "Audit records that could not be written yet",
});

register.registerMetric(httpRequestDuration);
register.registerMetric(httpRequestsTotal);
register.registerMetric(refreshReuseCounter);
register.registerMetric(failedLoginCounter);
register.registerMetric(blockedLoginCounter);
register.registerMetric(successfulLoginCounter);
register.registerMetric(passwordResetCounter);
register.registerMetric(mfaEventCounter);
register.registerMetric(accountsOverLockoutThreshold);
register.registerMetric(accountLockoutMonitorConfigured);
register.registerMetric(pointsAwardedCounter);
register.registerMetric(clientErrorReportsCounter);
register.registerMetric(auditOutboxBacklog);

function resolveRouteLabel(req: Request): string {
  const maybeRoute: unknown = req.route;
  if (maybeRoute && typeof maybeRoute === "object" && "path" in maybeRoute) {
    const routePath = (maybeRoute as { path?: unknown }).path;
    if (typeof routePath === "string" && routePath.length > 0) {
      return req.baseUrl ? `${req.baseUrl}${routePath}` : routePath;
    }
  }
  if (req.baseUrl) {
    return req.baseUrl;
  }
  return requestRoute(req);
}

export function metricsMiddleware(req: Request, res: Response, next: NextFunction) {
  const endTimer = httpRequestDuration.startTimer({
    method: req.method,
    route: resolveRouteLabel(req),
  });

  res.on("finish", () => {
    const labels = {
      method: req.method,
      route: resolveRouteLabel(req),
      status_code: String(res.statusCode),
    };
    endTimer(labels);
    httpRequestsTotal.inc(labels);
  });

  next();
}

async function updateAccountLockoutIncidents(): Promise<void> {
  const threshold = env.authAccountLockoutAlertThreshold;
  accountLockoutMonitorConfigured.set(threshold === undefined ? 0 : 1);
  if (threshold === undefined) {
    accountsOverLockoutThreshold.set(0);
    return;
  }

  const { db } = await import("../db/index.js");
  const since = new Date(Date.now() - 10 * 60 * 1000);
  // Subquery returns an aggregate row per account; outer query returns only a
  // count. Account identities never leave PostgreSQL or reach metrics labels.
  const triggeredAccounts = db("audit_log")
    .select("actor_user_id")
    .where({
      entity_type: "auth",
      action: "auth.login_lockout_started",
    })
    .whereNotNull("actor_user_id")
    .where("created_at", ">=", since)
    .groupBy("actor_user_id")
    .havingRaw("count(*) > ?", [threshold]);
  const row = await db
    .from(triggeredAccounts.as("over_threshold"))
    .count({ count: "*" })
    .first<{ count: number | string }>();
  accountsOverLockoutThreshold.set(Number(row?.count ?? 0));
}

async function updateAuditOutboxBacklog(): Promise<void> {
  const { countAuditOutbox } = await import("../modules/common/audit-outbox.service.js");
  auditOutboxBacklog.set(await countAuditOutbox());
}

export async function metricsRoute(_req: Request, res: Response) {
  // Without the database, the other metrics matter most: keep the last value and go on.
  await Promise.all([
    updateAccountLockoutIncidents(),
    updateAuditOutboxBacklog().catch((err: unknown) => {
      logger.warn({ err }, "[metrics] Could not count the stored audit records");
    }),
  ]);
  res.set("Content-Type", register.contentType);
  const metrics = await register.metrics();
  res.end(metrics);
}

export function incrementRefreshReuse() {
  refreshReuseCounter.inc();
}

export function incrementAuthFailedLogin(): void {
  failedLoginCounter.inc();
}

export function incrementAuthBlockedLogin(scope: "account" | "ip"): void {
  blockedLoginCounter.inc({ scope });
}

export function incrementAuthLoginSuccess(factor: "password" | "mfa"): void {
  successfulLoginCounter.inc({ factor });
}

export function incrementAuthPasswordReset(
  outcome: "requested" | "completed" | "invalid_token" | "failed",
): void {
  passwordResetCounter.inc({ outcome });
}

export function incrementAuthMfaEvent(
  event: "enrolled" | "disabled" | "login_failed" | "login_success" | "blocked",
): void {
  mfaEventCounter.inc({ event });
}

export function incrementClientErrorReport(kind: "error" | "unhandledrejection" | "logger"): void {
  clientErrorReportsCounter.inc({ kind });
}

export function incrementPointsAwarded(rule: string, amount: number) {
  pointsAwardedCounter.inc({ rule }, amount);
}

/**
 * Stop default metrics collection
 * This should be called during test teardown to prevent open handles
 * Note: In test environment, default metrics are not collected, so this is a no-op
 */
export function stopMetricsCollection(): void {
  if (defaultMetricsCollector) {
    defaultMetricsCollector();
    defaultMetricsCollector = null;
  }
  // Note: We don't clear the register as tests may need to access metrics
}
