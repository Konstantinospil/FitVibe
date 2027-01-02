import { createPrivateKey, createPublicKey } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { runSetup } from "../../apps/backend/src/setup.js";

describe("setup commands (ADR-090)", () => {
  let directory: string;

  beforeEach(() => {
    directory = mkdtempSync(path.join(tmpdir(), "fitvibe-setup-"));
  });

  afterEach(() => {
    rmSync(directory, { recursive: true, force: true });
  });

  it("creates a matching key pair that only its owner reads, and never replaces one", async () => {
    const keys = path.join(directory, "keys");
    await runSetup(["create-keys", keys]);

    const privateFile = path.join(keys, "jwt_rs256.key");
    const privatePem = readFileSync(privateFile, "utf8");
    const derived = createPublicKey(createPrivateKey(privatePem)).export({
      type: "spki",
      format: "pem",
    });
    expect(readFileSync(path.join(keys, "jwt_rs256.pub"), "utf8")).toBe(derived);
    expect(statSync(privateFile).mode & 0o777).toBe(0o400);

    await expect(runSetup(["create-keys", keys])).rejects.toThrow("EEXIST");
    expect(readFileSync(privateFile, "utf8")).toBe(privatePem);
  });

  it("names the commands it knows and the settings it misses", async () => {
    await expect(runSetup(["unknown"])).rejects.toThrow("bootstrap-superadmin");
    await expect(runSetup(["create-keys"])).rejects.toThrow("directory");
    const original = process.env.SUPERADMIN_USERNAME;
    delete process.env.SUPERADMIN_USERNAME;
    try {
      await expect(runSetup(["bootstrap-superadmin"])).rejects.toThrow("SUPERADMIN_USERNAME");
    } finally {
      if (original !== undefined) process.env.SUPERADMIN_USERNAME = original;
    }
  });
});
