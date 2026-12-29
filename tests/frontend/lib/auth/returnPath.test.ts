import { describe, expect, it } from "vitest";
import { returnPath } from "../../../../apps/frontend/src/lib/auth/returnPath";

describe("returnPath", () => {
  it.each([
    ["the page asked for", { from: { pathname: "/sessions/1", hash: "" } }, "/sessions/1"],
    ["a share link with its token", { from: { pathname: "/shared", hash: "#t" } }, "/shared#t"],
    ["the path passed on by the two-factor step", { from: "/shared#t" }, "/shared#t"],
    ["Home without a request", null, "/"],
    ["Home for another site", { from: { pathname: "//evil.example", hash: "" } }, "/"],
    ["Home for an address with a protocol", { from: "/https://evil.example" }, "/"],
    ["Home for something else", { from: { pathname: 5 } }, "/"],
  ])("goes to %s", (_case, state, path) => {
    expect(returnPath(state)).toBe(path);
  });
});
