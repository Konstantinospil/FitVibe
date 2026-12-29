/**
 * The API description covers exactly the routes the server has (#808, C3): no route is
 * missing, none is invented, and access rules match. Bodies are compared where a route
 * checks them with `validate`; many handlers parse their body themselves, and those
 * entries are only as good as their author.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { z, type ZodType } from "zod";
import committedSpec from "../../../apps/backend/openapi/openapi.json";
import { registeredRoutes, type RegisteredRoute } from "./registered-routes.js";

type RbacModule = typeof import("../../../apps/backend/src/modules/common/rbac.middleware.js");
type ValidationModule = typeof import("../../../apps/backend/src/utils/validation.js");

jest.mock("../../../apps/backend/src/modules/common/rbac.middleware.js", () => {
  const actual = jest.requireActual<RbacModule>(
    "../../../apps/backend/src/modules/common/rbac.middleware.js",
  );
  return {
    ...actual,
    requireRole: (roles: string | string[]) =>
      Object.assign(actual.requireRole(roles), { requiredRole: [roles].flat().join("|") }),
  };
});
jest.mock("../../../apps/backend/src/utils/validation.js", () => {
  const actual = jest.requireActual<ValidationModule>(
    "../../../apps/backend/src/utils/validation.js",
  );
  return {
    ...actual,
    validate: (schema: ZodType, target: "body" | "query" | "params" = "body") =>
      Object.assign(
        actual.validate(schema, target),
        target === "body" ? { bodySchema: schema } : {},
      ),
  };
});

const BACKEND = path.resolve(__dirname, "../../../apps/backend");
const API_PREFIX = "/api/v1";

/** Reviewed exceptions, each with its reason. */
const NOT_DESCRIBED = new Map([
  ["get /.well-known/jwks.json", "Outside /api/v1; the same keys are at GET /auth/jwks."],
]);
const NOT_ALWAYS_REGISTERED = new Map([
  ["get /metrics", "Registered only when METRICS_ENABLED is set, for Prometheus."],
]);

/** What the description must say about a field like the server's own schema. */
const FIELD_RULES = ["type", "minLength", "maxLength", "minimum", "maximum", "enum", "format"];

interface Operation {
  security?: unknown[];
  "x-required-role"?: string;
  requestBody?: { content?: Record<string, { schema?: SchemaObject }> };
}
interface SchemaObject {
  $ref?: string;
  properties?: Record<string, Record<string, unknown>>;
  required?: string[];
}

const operations = new Map(
  Object.entries(committedSpec.paths).flatMap(([route, methods]) =>
    Object.entries(methods).map(
      ([method, operation]) => [`${method} ${route}`, operation as Operation] as const,
    ),
  ),
);
const keyOf = ({ method, path: route }: RegisteredRoute) =>
  `${method} ${route.startsWith(API_PREFIX) ? route.slice(API_PREFIX.length) : route}`;

function resolveSchema(schema: SchemaObject | undefined): SchemaObject | undefined {
  const name = schema?.$ref?.split("/").at(-1);
  return name ? (committedSpec.components.schemas as Record<string, SchemaObject>)[name] : schema;
}

describe("the API description matches the registered routes", () => {
  let routes: Map<string, RegisteredRoute>;

  beforeAll(async () => {
    routes = new Map((await registeredRoutes()).map((route) => [keyOf(route), route]));
  });

  it("describes every registered route", () => {
    const missing = [...routes.keys()].filter(
      (key) => !operations.has(key) && !NOT_DESCRIBED.has(key),
    );
    expect(missing).toEqual([]);
  });

  it("describes no route that doesn't exist", () => {
    const invented = [...operations.keys()].filter(
      (key) => !routes.has(key) && !NOT_ALWAYS_REGISTERED.has(key),
    );
    expect(invented).toEqual([]);
  });

  it("says who may call each route", () => {
    const wrong = [...routes].flatMap(([key, route]) => {
      const operation = operations.get(key);
      if (!operation) {
        return [];
      }
      const documented = Boolean(operation.security?.length);
      const role = operation["x-required-role"];
      return documented === route.signedIn && role === route.requiredRole
        ? []
        : [`${key}: signed in ${route.signedIn}, role ${route.requiredRole ?? "any"}`];
    });
    expect(wrong).toEqual([]);
  });

  it("lists the fields and limits that the server validates in a request body", () => {
    const wrong = [...routes].flatMap(([key, { bodySchema }]) => {
      const content = operations.get(key)?.requestBody?.content;
      if (!bodySchema) {
        return [];
      }
      const documented = resolveSchema(Object.values(content ?? {})[0]?.schema);
      const actual = z.toJSONSchema(bodySchema as ZodType, {
        target: "openapi-3.0",
        io: "input",
        unrepresentable: "any",
      }) as SchemaObject;
      const fields = (schema?: SchemaObject) =>
        JSON.stringify([
          Object.entries(schema?.properties ?? {})
            .map(([name, field]) => [name, ...FIELD_RULES.map((rule) => field[rule] ?? null)])
            .sort(),
          [...(schema?.required ?? [])].sort(),
        ]);
      return fields(documented) === fields(actual) ? [] : [`${key}: ${fields(actual)}`];
    });
    expect(wrong).toEqual([]);
  });

  it("is generated from the current sources", () => {
    const directory = mkdtempSync(path.join(tmpdir(), "openapi-"));
    try {
      execFileSync(process.execPath, ["scripts/generate-openapi.mjs"], {
        cwd: BACKEND,
        env: { ...process.env, OPENAPI_OUTPUT_DIR: directory },
        stdio: "pipe",
      });
      // The pre-commit hook reformats the committed file, so only the content counts.
      const content = (folder: string) =>
        JSON.stringify(JSON.parse(readFileSync(path.join(folder, "openapi.json"), "utf8")));
      // A plain comparison: a diff of the whole file would be unreadable.
      expect(content(directory) === content(path.join(BACKEND, "openapi"))).toBe(true);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
});
