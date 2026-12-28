# ADR-007 — Idempotency Policy for Writes

> **File:** docs/2.Technical_Design_Document/2.f.Architectural_Decision_Documentation/ADR-007-idempotency-policy-for-writes.md  
> **Purpose:** Prevent duplicate side‑effects on retried client requests and provide deterministic, safe replays.

---

id: ADR-007
title: "Idempotency Policy for Writes"
status: "Accepted"
date: "2025-10-13"
owners: ["Dr. Konstantinos Pilpilidis"]
version: "1.1"
links:

- TDD §5.7: "Command handling & retries"
- TDD §7.14: "HTTP conventions"

---

## Context

The SPA and future mobile clients perform retries on network failures. Without idempotency, duplicate POST/PUT/PATCH requests can create extra resources or apply the same mutation multiple times. We need a consistent policy and server storage model to deduplicate safely across instances and after restarts.

## Decision

Writes that create something or that a client may repeat accept an optional **`Idempotency-Key`** header. The key is opaque, chosen by the client, and stands for one operation. Without the header a request runs as usual.

### Rules

- The key has 1 to 200 characters, otherwise `400 E.IDEMPOTENCY.INVALID`. It is scoped to the user, the method and the route pattern (`/api/v1/feed/item/:feedItemId/nod`).
- The server stores a SHA-256 hash of the request's payload and, once the request has succeeded, its status and body.
- Same key, same payload, finished: the stored answer is returned and nothing runs again.
- Same key, different payload: `409 E.IDEMPOTENCY.MISMATCH`.
- Same key while the first request is still running: `409 E.IDEMPOTENCY.IN_PROGRESS`.
- **A request that failed releases its key,** so the same key can try again. Failures are not stored or replayed. A handler that saves and then fails in a later step would save twice on the next try, so such a step belongs in the transaction or only logs its failure, as the summary refresh after a saved workout does. Two steps don't follow this yet: updating the plan's progress and publishing to the feed after a workout is saved.

### Storage & concurrency

- PostgreSQL, table `idempotency_keys`, with a unique index on user, method, route and key. The insert decides which of two simultaneous requests runs. There is no Redis copy, so a key can't be lost when Redis restarts.
- Keys older than 24 hours are deleted by the retention sweep. Nothing starts that sweep on a schedule yet (#96, ADR-050); until then keys stay longer, which only means that an old key is still recognised.
- If the server stops in the middle of a request, its key stays "in progress" until the sweep deletes it. A client then uses a new key.

### Responses

- `Idempotency-Key` is returned with the first and with replayed answers.
- `Idempotent-Replayed: true` marks a replayed answer.

## Consequences

- Prevents duplicate resource creation and repeated charges/side‑effects.
- One more write and one update per request with a key; no additional infrastructure.

## Alternatives Considered

- **No idempotency**: Simpler but unsafe.
- **Request signatures without storage**: Cannot protect across restarts or multi‑node.

## QA & Acceptance

- `tests/backend/modules/common/idempotency.service.test.ts` and `idempotency.helpers.test.ts`: replay, mismatch, in progress, failure.
- `tests/backend/integration/idempotency-retry.integration.test.ts`: a failed request runs again with its key, a successful one only once.
- `tests/backend/integration/avatar-upload.integration.test.ts`: replay of an upload, and refusal of another file with the same key.

## Backout Plan

Clients leave the header out; the server then runs every request.

## Change Log

- **1.0 (2025-10-13):** Initial proposal.
- **1.1 (2026-12-28):** Describes what is built (#808 C7): PostgreSQL instead of Redis, the header is optional, and only successes are stored. Fixed at the same time: a failed request kept its key "in progress", so every retry got `409`.
