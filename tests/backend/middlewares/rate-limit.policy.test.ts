import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { getRouteRateLimitPolicy } from "../../../apps/backend/src/middlewares/rate-limit.policy.js";

const SOURCE = path.resolve(__dirname, "../../../apps/backend/src");

/** `rateLimit("key")` and its siblings without their own numbers. */
const CALL_WITH_DEFAULTS = /\brateLimit(?:ByUser|ByIPAndEmail)?\(\s*"(\w+)"\s*,?\s*\)/g;

describe("route rate-limit policies", () => {
  it("has limits for every route that names none; without them it answers 500", () => {
    const keys = readdirSync(SOURCE, { recursive: true, encoding: "utf8" })
      .filter((file) => file.endsWith(".ts"))
      .flatMap((file) => [
        ...readFileSync(path.join(SOURCE, file), "utf8").matchAll(CALL_WITH_DEFAULTS),
      ])
      .map(([, key]) => key);

    expect(keys).toContain("legal_parameters");
    const missing = [...new Set(keys)].filter((key) => {
      try {
        return !getRouteRateLimitPolicy(key);
      } catch {
        return true;
      }
    });
    expect(missing).toEqual([]);
  });
});
