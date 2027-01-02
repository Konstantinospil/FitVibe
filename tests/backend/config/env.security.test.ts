import { generateKeyPairSync } from "node:crypto";

/** Any value that is long enough for production. */
const DATABASE_PASSWORD = "unit-test-database-password";

describe("environment security configuration", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    jest.resetModules();
    process.env = { ...originalEnv };
    process.env.NODE_ENV = "production";
    delete process.env.DATABASE_URL;
    delete process.env.METRICS_ENABLED;
    delete process.env.METRICS_TOKEN;
    process.env.PGPASSWORD = DATABASE_PASSWORD;
    process.env.JWT_PRIVATE_KEY_PATH = "/definitely/missing/private.pem";
    process.env.JWT_PUBLIC_KEY_PATH = "/definitely/missing/public.pem";
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  it("rejects production startup without persistent JWT keys", async () => {
    delete process.env.JWT_PRIVATE_KEY;
    delete process.env.JWT_PUBLIC_KEY;

    await expect(import("../../../apps/backend/src/config/env.js")).rejects.toThrow(
      "Production requires persistent JWT signing keys",
    );
  });

  it("derives the public key when only a valid private key is configured", async () => {
    const { privateKey } = generateKeyPairSync("rsa", {
      modulusLength: 2048,
      privateKeyEncoding: { type: "pkcs8", format: "pem" },
      publicKeyEncoding: { type: "spki", format: "pem" },
    });

    process.env.JWT_PRIVATE_KEY = privateKey;
    delete process.env.JWT_PUBLIC_KEY;

    const { RSA_KEYS } = await import("../../../apps/backend/src/config/env.js");

    expect(RSA_KEYS.privateKey).toContain("PRIVATE KEY");
    expect(RSA_KEYS.publicKey).toContain("PUBLIC KEY");
  });

  it("rejects mismatched JWT key pairs", async () => {
    const first = generateKeyPairSync("rsa", {
      modulusLength: 2048,
      privateKeyEncoding: { type: "pkcs8", format: "pem" },
      publicKeyEncoding: { type: "spki", format: "pem" },
    });
    const second = generateKeyPairSync("rsa", {
      modulusLength: 2048,
      privateKeyEncoding: { type: "pkcs8", format: "pem" },
      publicKeyEncoding: { type: "spki", format: "pem" },
    });

    process.env.JWT_PRIVATE_KEY = first.privateKey;
    process.env.JWT_PUBLIC_KEY = second.publicKey;

    await expect(import("../../../apps/backend/src/config/env.js")).rejects.toThrow(
      "do not form a matching key pair",
    );
  });

  describe("database password (#785)", () => {
    const refusal = "Production requires a database password of at least 16 characters";
    const loadEnvModule = () => import("../../../apps/backend/src/config/env.js");

    it.each(["fitvibe", "postgres", "CHANGE_ME", "x".repeat(15), " ".repeat(16), ""])(
      "refuses to start production with %j",
      async (password) => {
        process.env.PGPASSWORD = password;
        await expect(loadEnvModule()).rejects.toThrow(refusal);
      },
    );

    it("refuses a missing password and names the variable", async () => {
      // dotenv would fill the variable from a local .env file if it were deleted
      jest.doMock("dotenv", () => ({ config: jest.fn() }));
      delete process.env.PGPASSWORD;
      await expect(loadEnvModule()).rejects.toThrow("Set PGPASSWORD");
      jest.dontMock("dotenv");
    });

    it.each([
      ["a short one", "postgresql://fitvibe:fitvibe@db:5432/fitvibe"],
      ["an unreadable URL", "not a url"],
    ])(
      "checks the password of DATABASE_URL, which wins over PGPASSWORD: %s",
      async (_case, url) => {
        process.env.DATABASE_URL = url;
        await expect(loadEnvModule()).rejects.toThrow(refusal);
      },
    );

    it.each([
      "postgresql://fitvibe:a%2Flong%20enough%20one@db:5432/fitvibe",
      // pg takes the password from PGPASSWORD when the URL has none
      "postgresql://fitvibe@db:5432/fitvibe",
    ])("starts with %s", async (url) => {
      process.env.DATABASE_URL = url;
      await expect(loadEnvModule()).resolves.toBeDefined();
    });

    it("accepts the shortest allowed password", async () => {
      process.env.PGPASSWORD = "x".repeat(16);
      await expect(loadEnvModule()).resolves.toBeDefined();
    });

    it("accepts a short password outside production, but has no default", async () => {
      jest.doMock("dotenv", () => ({ config: jest.fn() }));
      process.env.NODE_ENV = "development";
      process.env.PGPASSWORD = "local";
      expect((await loadEnvModule()).env.database.password).toBe("local");

      jest.resetModules();
      delete process.env.PGPASSWORD;
      expect((await loadEnvModule()).env.database.password).toBeUndefined();
      jest.dontMock("dotenv");
    });
  });

  describe("metrics (#786)", () => {
    it("are off unless enabled", async () => {
      const { env } = await import("../../../apps/backend/src/config/env.js");
      expect(env.metricsEnabled).toBe(false);
    });

    it.each(["", "too-short"])("need a long token in production, not %j", async (token) => {
      process.env.METRICS_ENABLED = "true";
      process.env.METRICS_TOKEN = token;
      await expect(import("../../../apps/backend/src/config/env.js")).rejects.toThrow(
        "METRICS_ENABLED=true needs a METRICS_TOKEN",
      );
    });

    it("start in production with a long token", async () => {
      process.env.METRICS_ENABLED = "true";
      process.env.METRICS_TOKEN = "m".repeat(32);
      const { env } = await import("../../../apps/backend/src/config/env.js");
      expect(env).toMatchObject({ metricsEnabled: true, metricsToken: "m".repeat(32) });
    });
  });
});
