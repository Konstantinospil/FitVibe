# API Reference Generation

`apps/backend/openapi/openapi.json` is an OpenAPI 3.1 description of the REST API. It is generated and committed. Contract tests compare it with the server.

## Where the description comes from

`pnpm openapi:build` runs `apps/backend/scripts/generate-openapi.mjs` and writes the file. The content is written by hand in two places:

| File                           | Describes                                                                             | How                                                                             |
| ------------------------------ | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `scripts/generate-openapi.mjs` | Routes whose request and response bodies are described in full, and all named schemas | One entry per route                                                             |
| `scripts/openapi-routes.mjs`   | The other routes                                                                      | Short form: purpose, who may call it, parameters, request body and status codes |

The generator doesn't read the route files or the zod schemas. The tests below find the differences.

**Known limit:** the short form doesn't describe response bodies. Move a route to `generate-openapi.mjs` when a client needs its response.

## Adding or changing a route

1. Add or change its entry. For most routes, one line in `openapi-routes.mjs` is enough.
2. Run `pnpm openapi:build`.
3. Commit the changed `openapi.json` with the code.

`x-required-role` names the role that a route demands. A superadmin may also call the routes for admins.

## What CI checks

Both tests are part of `Backend Tests`, which reads the committed file.

`tests/backend/contract/openapi-routes.contract.test.ts` builds the Express app and fails when:

- a registered route is missing from the description;
- the description names a route that doesn't exist;
- a route demands a sign-in or a role and the description says otherwise, or the reverse;
- a route's `validate` middleware checks other body fields than the description lists;
- the committed file differs from a fresh one.

Two exceptions are listed there with their reasons: `GET /.well-known/jwks.json` lies outside `/api/v1`, and `GET /metrics` is registered only when metrics are enabled.

`tests/backend/contract/openapi.contract.test.ts` compares the named request schemas and their limits with the zod schemas.

Two more jobs generate the file again: `API Contract Tests` runs the second test against the fresh file, and `Build OpenAPI spec` checks that it is valid JSON and uploads it as an artifact. Neither compares it with the committed file.
