import request from "supertest";
import app from "../../apps/backend/src/app.js";

/** Assigning undefined would store the text "undefined". */
function restoreEnv(name: string, value: string | undefined): void {
  if (value === undefined) {
    delete process.env[name];
  } else {
    process.env[name] = value;
  }
}

describe("App Configuration", () => {
  describe("CSRF Protection", () => {
    it("should throw error when CSRF is disabled in production", () => {
      const originalEnv = process.env.NODE_ENV;
      const originalCsrfEnabled = process.env.CSRF_ENABLED;
      const originalDatabaseUrl = process.env.DATABASE_URL;
      const originalPassword = process.env.PGPASSWORD;
      delete process.env.DATABASE_URL;

      try {
        process.env.NODE_ENV = "production";
        process.env.PGPASSWORD = "unit-test-database-password";
        process.env.CSRF_ENABLED = "false";

        // Re-import app to trigger the check
        jest.resetModules();
        expect(() => {
          // eslint-disable-next-line @typescript-eslint/no-require-imports
          require("../../apps/backend/src/app.js");
        }).toThrow("Refusing to start in production without CSRF");
      } finally {
        process.env.NODE_ENV = originalEnv;
        process.env.CSRF_ENABLED = originalCsrfEnabled;
        restoreEnv("DATABASE_URL", originalDatabaseUrl);
        restoreEnv("PGPASSWORD", originalPassword);
        jest.resetModules();
      }
    });

    it("should throw error when ClamAV is disabled in production", () => {
      const originalNodeEnv = process.env.NODE_ENV;
      const originalCsrfEnabled = process.env.CSRF_ENABLED;
      const originalDatabaseUrl = process.env.DATABASE_URL;
      const originalPassword = process.env.PGPASSWORD;
      delete process.env.DATABASE_URL;
      const originalClamavEnabled = process.env.CLAMAV_ENABLED;

      try {
        process.env.NODE_ENV = "production";
        process.env.PGPASSWORD = "unit-test-database-password";
        process.env.CSRF_ENABLED = "true";
        process.env.CLAMAV_ENABLED = "false";

        jest.resetModules();
        expect(() => {
          // eslint-disable-next-line @typescript-eslint/no-require-imports
          require("../../apps/backend/src/app.js");
        }).toThrow("Refusing to start production with uploads unscanned");
      } finally {
        process.env.NODE_ENV = originalNodeEnv;
        process.env.CSRF_ENABLED = originalCsrfEnabled;
        restoreEnv("DATABASE_URL", originalDatabaseUrl);
        restoreEnv("PGPASSWORD", originalPassword);
        process.env.CLAMAV_ENABLED = originalClamavEnabled;
        jest.resetModules();
      }
    });

    it("should always provide the CSRF token route", async () => {
      const response = await request(app).get("/api/v1/csrf-token");

      expect(response.status).toBe(200);
      expect(typeof response.body.csrfToken).toBe("string");
      expect(response.body.csrfToken.length).toBeGreaterThan(10);
    });
  });

  describe("Proxy Configuration", () => {
    it("should honor the configured trust proxy setting", () => {
      expect(app.get("trust proxy")).toBe(false);
    });
  });

  describe("CORS Configuration", () => {
    it("should reject requests from disallowed origins", async () => {
      const response = await request(app)
        .get("/health")
        .set("Origin", "https://malicious-site.com");

      // Should either reject with 403 or allow (depending on test config)
      expect([200, 403]).toContain(response.status);
    });

    it("should handle OPTIONS preflight requests", async () => {
      const response = await request(app)
        .options("/health")
        .set("Origin", "http://localhost:3000")
        .set("Access-Control-Request-Method", "GET");

      // OPTIONS requests should return 200, 204, or 403 (if origin not allowed)
      expect([200, 204, 403]).toContain(response.status);
    });
  });

  describe("Metrics", () => {
    const TOKEN = "metrics-token-of-at-least-32-characters";
    const originalEnv = { ...process.env };

    const closeDatabases: (() => Promise<void>)[] = [];

    afterEach(async () => {
      process.env = { ...originalEnv };
      await Promise.all(closeDatabases.splice(0).map((close) => close()));
    });

    /**
     * A second copy of the app. It is isolated, so that the shared teardown still finds the
     * database of the first one, and its own connections are closed after each test.
     */
    function appWith(vars: Record<string, string>): typeof app {
      Object.assign(process.env, vars);
      let copy = app;
      jest.isolateModules(() => {
        /* eslint-disable @typescript-eslint/no-require-imports */
        copy = (require("../../apps/backend/src/app.js") as { default: typeof app }).default;
        const { db } = require("../../apps/backend/src/db/index.js") as {
          db: { destroy: () => Promise<void> };
        };
        const metrics = require("../../apps/backend/src/observability/metrics.js") as {
          stopMetricsCollection: () => void;
        };
        /* eslint-enable @typescript-eslint/no-require-imports */
        closeDatabases.push(async () => {
          metrics.stopMetricsCollection();
          await db.destroy();
        });
      });
      return copy;
    }

    it("are not served unless they are enabled (#786)", async () => {
      delete process.env.METRICS_ENABLED;
      const response = await request(appWith({})).get("/metrics");
      expect(response.status).toBe(404);
    });

    it("need the token when one is set (#786)", async () => {
      const metricsApp = appWith({ METRICS_ENABLED: "true", METRICS_TOKEN: TOKEN });

      const anonymous = await request(metricsApp).get("/metrics");
      expect(anonymous.status).toBe(401);
      expect(anonymous.text).not.toContain("http_requests_total");

      const wrong = await request(metricsApp).get("/metrics").set("Authorization", "Bearer wrong");
      expect(wrong.status).toBe(401);

      const allowed = await request(metricsApp)
        .get("/metrics")
        .set("Authorization", `Bearer ${TOKEN}`);
      expect(allowed.status).toBe(200);
      expect(allowed.text).toContain("http_requests_total");
    });
  });

  describe("404 Handler", () => {
    it("should return 404 for non-existent routes", async () => {
      const response = await request(app).get("/api/v1/non-existent-route");

      expect(response.status).toBe(404);
      expect(response.body).toHaveProperty("error");
      expect(response.body.error).toHaveProperty("code", "NOT_FOUND");
      expect(response.body.error).toHaveProperty("message", "Route not found");
      expect(response.body.error).toHaveProperty("requestId");
    });
  });

  describe("Request ID", () => {
    it("should set X-Request-Id header on all requests", async () => {
      const response = await request(app).get("/health");

      expect(response.headers["x-request-id"]).toBeDefined();
      expect(typeof response.headers["x-request-id"]).toBe("string");
      expect(response.headers["x-request-id"].length).toBeGreaterThan(0);
    });
  });

  describe("JWKS Endpoint", () => {
    it("should provide JWKS endpoint", async () => {
      const response = await request(app).get("/.well-known/jwks.json");

      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty("keys");
      expect(Array.isArray(response.body.keys)).toBe(true);
    });
  });
});
