import type { Request } from "express";

/** `/api/v1/<module>`: enough to find the module, too short to name an athlete. */
const API_PREFIX = "api";
const KNOWN_API_SEGMENTS = 3;
const KNOWN_PAGE_SEGMENTS = 1;
const WILDCARD = /[*{]/;

const segmentsOf = (path: string): string[] => path.split("/").filter(Boolean);

/**
 * The route an address belongs to, for example `/api/v1/users/:alias/follow`.
 *
 * The address itself can hold aliases, user IDs and one-time tokens, so it is
 * never logged (ADR-077) and never a metric label (ADR-006). An address without a
 * matching route keeps only its known beginning.
 */
export function requestRoute(req: Request): string {
  const address = segmentsOf((req.originalUrl || req.path).split("?")[0]);
  const { path: routePath } = (req.route ?? {}) as { path?: unknown };

  if (typeof routePath === "string" && !WILDCARD.test(routePath)) {
    const pattern = segmentsOf(routePath);
    if (pattern.length <= address.length) {
      // req.baseUrl is already reset when an error is handled, so the mount path
      // is what the address has in front of the route's own segments.
      const mountPath = address.slice(0, address.length - pattern.length);
      return `/${[...mountPath, ...pattern].join("/")}`;
    }
  }

  const known = address[0] === API_PREFIX ? KNOWN_API_SEGMENTS : KNOWN_PAGE_SEGMENTS;
  const kept = `/${address.slice(0, known).join("/")}`;
  return address.length > known ? `${kept}/*` : kept;
}
