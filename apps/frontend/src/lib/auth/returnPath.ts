interface RequestedLocation {
  pathname?: unknown;
  hash?: unknown;
}

/** A path inside this app; anything else could lead to another site. */
const isOwnPath = (path: unknown): path is string =>
  typeof path === "string" &&
  path.startsWith("/") &&
  !path.startsWith("//") &&
  !path.includes("://");

/**
 * Where to go after signing in: the page the athlete asked for, or Home. Reads the
 * state of the sign-in pages, whose `from` is a location or, after the two-factor
 * step, already a path. A share link keeps its token after the `#`.
 */
export function returnPath(state: unknown): string {
  const from = (state as { from?: RequestedLocation | string } | null)?.from;
  if (typeof from === "string") {
    return isOwnPath(from) ? from : "/";
  }
  if (!isOwnPath(from?.pathname)) {
    return "/";
  }
  return `${from.pathname}${typeof from.hash === "string" ? from.hash : ""}`;
}
