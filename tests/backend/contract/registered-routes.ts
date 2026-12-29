/**
 * Every route the live Express app serves. Express 5 doesn't keep the path a router
 * was mounted on, so `use` is recorded while the app is being built. Import this
 * module instead of the app.
 */
import { Router } from "express";

interface Layer {
  handle: unknown;
  name: string;
  route?: { path: string; stack: Array<{ method?: string; handle: Handler }> };
}
type Handler = ((...args: unknown[]) => unknown) & {
  /** Set by the contract test's stand-ins for `requireRole` and `validate`. */
  requiredRole?: string;
  bodySchema?: unknown;
};
interface RouterLike {
  stack: Layer[];
}

export interface RegisteredRoute {
  method: string;
  path: string;
  /** The route refuses a caller without an access token. */
  signedIn: boolean;
  requiredRole?: string;
  /** The zod schema that `validate` applies to the request body. */
  bodySchema?: unknown;
}

const ACCESS_CHECK = "requireAccessToken";

const mounts = new Map<unknown, Map<unknown, string>>();

function recordMounts(): () => void {
  const prototype = Router.prototype as { use: (...args: unknown[]) => unknown };
  const original = prototype.use;
  prototype.use = function use(this: unknown, ...args: unknown[]) {
    if (typeof args[0] === "string") {
      const children = mounts.get(this) ?? new Map<unknown, string>();
      args.slice(1).forEach((handler) => children.set(handler, args[0] as string));
      mounts.set(this, children);
    }
    return original.apply(this, args);
  };
  return () => {
    prototype.use = original;
  };
}

/** What `router.use(...)` demands of every route registered after it. */
interface Guard {
  signedIn: boolean;
  requiredRole?: string;
}

function routesOf(router: RouterLike, prefix: string, inherited: Guard): RegisteredRoute[] {
  const guard = { ...inherited };
  return router.stack.flatMap(({ handle, name, route }) => {
    if (route) {
      const path = `${prefix}${route.path === "/" ? "" : route.path}`.replace(/:(\w+)/g, "{$1}");
      const methods = new Set(route.stack.flatMap(({ method }) => (method ? [method] : [])));
      return [...methods].map((method) => {
        const handlers = route.stack
          .filter((layer) => layer.method === method)
          .map((layer) => layer.handle);
        return {
          method,
          path,
          signedIn: guard.signedIn || handlers.some((handler) => handler.name === ACCESS_CHECK),
          requiredRole:
            handlers.find((handler) => handler.requiredRole)?.requiredRole ?? guard.requiredRole,
          bodySchema: handlers.find((handler) => handler.bodySchema)?.bodySchema,
        };
      });
    }
    const child = handle as Partial<RouterLike>;
    const mount = mounts.get(router)?.get(handle);
    if (child.stack) {
      return routesOf(child as RouterLike, prefix + (mount ?? ""), guard);
    }
    // `router.use(requireAccessToken)` guards everything registered after it.
    if (mount === undefined) {
      guard.signedIn ||= name === ACCESS_CHECK;
      guard.requiredRole = (handle as Handler).requiredRole ?? guard.requiredRole;
    }
    return [];
  });
}

export async function registeredRoutes(): Promise<RegisteredRoute[]> {
  const stop = recordMounts();
  try {
    const { default: app } = await import("../../../apps/backend/src/app.js");
    return routesOf((app as unknown as { router: RouterLike }).router, "", { signedIn: false });
  } finally {
    stop();
  }
}
