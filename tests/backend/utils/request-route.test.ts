import type { Request } from "express";
import { requestRoute } from "../../../apps/backend/src/utils/request-route.js";

const route = (originalUrl: string, path?: string): string =>
  requestRoute({ originalUrl, route: path === undefined ? undefined : { path } } as Request);

describe("requestRoute", () => {
  it.each([
    ["/api/v1/users/anna/follow", "/:alias/follow", "/api/v1/users/:alias/follow"],
    ["/api/v1/users/?q=anna", "/", "/api/v1/users"],
    ["/health", "/health", "/health"],
  ])("names the route of %s", (url, path, expected) => {
    expect(route(url, path)).toBe(expected);
  });

  it.each([
    ["/api/v1/users/anna/unknown", "/api/v1/users/*"],
    ["/api/v1/users", "/api/v1/users"],
    ["/verify/secret-token?x=1", "/verify/*"],
    ["/", "/"],
  ])("keeps only the beginning of the unmatched address %s", (url, expected) => {
    expect(route(url)).toBe(expected);
  });

  it("does not trust a wildcard route to hide the address", () => {
    expect(route("/api/v1/files/anna/me.jpg", "/*path")).toBe("/api/v1/files/*");
  });
});
