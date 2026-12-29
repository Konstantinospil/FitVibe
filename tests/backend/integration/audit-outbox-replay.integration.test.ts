/**
 * Stored audit records are written by the scheduled replay (ADR-037, #808 B5).
 */
import db from "../../../apps/backend/src/db/index.js";
import {
  MISSING_ACTOR_GRACE_MS,
  persistAuditOutbox,
  replayAuditOutbox,
  type AuditOutboxPayload,
} from "../../../apps/backend/src/modules/common/audit-outbox.service.js";
import { describeWithTestDatabase } from "../../setup/db-availability.js";
import { truncateAll } from "../../setup/test-helpers.js";
import { v4 as uuidv4 } from "uuid";

function record(overrides: Partial<AuditOutboxPayload> = {}): AuditOutboxPayload {
  return {
    id: uuidv4(),
    actor_user_id: null,
    entity_type: "session",
    action: "session.update",
    entity_id: uuidv4(),
    outcome: "success",
    request_id: null,
    metadata: { source: "outbox" },
    created_at: new Date().toISOString(),
    ...overrides,
  };
}

const store = (payload: AuditOutboxPayload) =>
  persistAuditOutbox(payload, new Error("primary insert failed"));

describeWithTestDatabase("Integration: audit outbox replay", () => {
  beforeEach(truncateAll);
  afterEach(truncateAll);

  it("writes a stored record once and reports an empty outbox", async () => {
    const payload = record();
    await store(payload);

    expect(await replayAuditOutbox()).toEqual({ flushed: 1, remaining: 0 });
    expect(await replayAuditOutbox()).toEqual({ flushed: 0, remaining: 0 });

    const rows = await db("audit_log").where({ id: payload.id });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ action: "session.update", metadata: { source: "outbox" } });
  });

  it("keeps a record that can't be written, reports it, and still writes the others", async () => {
    const broken = record({ entity_id: "not-a-uuid" });
    const good = record();
    await store(broken);
    await store(good);

    expect(await replayAuditOutbox()).toEqual({ flushed: 1, remaining: 1 });

    const [left] = await db("audit_outbox").select("*");
    expect(left).toMatchObject({ id: broken.id, attempt_count: 1 });
    expect(left.last_error).toContain("not-a-uuid");
    expect(await db("audit_log").where({ id: good.id })).toHaveLength(1);
  });

  it("clears the actor only once the account has been missing for the whole grace time", async () => {
    const payload = record({ actor_user_id: uuidv4() });
    await store(payload);

    expect(await replayAuditOutbox()).toEqual({ flushed: 0, remaining: 1 });

    await db("audit_outbox")
      .where({ id: payload.id })
      .update({ created_at: new Date(Date.now() - MISSING_ACTOR_GRACE_MS - 1000) });
    expect(await replayAuditOutbox()).toEqual({ flushed: 1, remaining: 0 });

    const [row] = await db("audit_log").where({ id: payload.id });
    expect(row.actor_user_id).toBeNull();
  });
});
