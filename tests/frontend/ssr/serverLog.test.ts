import { afterEach, describe, expect, it, vi } from "vitest";
import { loggedPageRoute, writeServerLog } from "../../src/ssr/serverLog.js";

const ID = "6b1f0c1e-1111-4222-8333-444455556666";

describe("page server log", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each([
    ["/reset-password?token=abc", "/reset-password"],
    [`/sessions/${ID}/correct`, "/sessions"],
    ["/", "/"],
    ["", "other"],
  ])("logs only the beginning of %s", (url, expected) => {
    expect(loggedPageRoute(url)).toBe(expected);
  });

  it("writes one JSON line without IDs, emails or tokens", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});

    writeServerLog("error", "Page could not be rendered", {
      route: `/sessions/${ID}`,
      error: new Error(`GET /api/v1/sessions/${ID}?token=abc for anna@example.com`),
    });

    const line = String(error.mock.calls[0][0]);
    expect(line).not.toMatch(/\n|6b1f0c1e|anna@|token=/);
    expect(JSON.parse(line)).toMatchObject({
      level: "error",
      route: "/sessions",
      msg: "Page could not be rendered",
      err: { message: "GET /api/v1/sessions/[id] for [email]" },
    });
  });

  it("writes messages and values that are not errors, too", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    writeServerLog("info", "Started");
    writeServerLog("warn", "Odd", { error: "anna@example.com" });

    expect(JSON.parse(String(warn.mock.calls[0][0]))).toEqual({
      level: "info",
      time: expect.any(String) as unknown,
      msg: "Started",
    });
    expect(JSON.parse(String(warn.mock.calls[1][0]))).toMatchObject({
      err: { message: "[email]" },
    });
  });
});
