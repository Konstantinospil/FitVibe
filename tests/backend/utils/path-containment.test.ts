import { isInsideDirectory } from "../../../apps/backend/src/utils/path-containment.js";

describe("isInsideDirectory (#791)", () => {
  it.each(["/app/storage/avatars/u1/a.png", "/app/storage/..name"])("accepts %s", (target) => {
    expect(isInsideDirectory("/app/storage", target)).toBe(true);
  });

  it.each([
    "/app/storage",
    "/app/storage-x/a.png",
    "/app/storage/../secrets",
    "/app",
    "/etc/passwd",
  ])("refuses %s", (target) => {
    expect(isInsideDirectory("/app/storage", target)).toBe(false);
  });
});
