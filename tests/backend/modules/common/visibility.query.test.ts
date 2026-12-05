import knex from "knex";

// A real query builder with no connection: the filters are checked by the SQL they compile to.
jest.mock("../../../../apps/backend/src/db/connection.js", () => {
  const { default: createKnex } = jest.requireActual("knex");
  return { db: createKnex({ client: "pg" }) };
});

import {
  whereActiveAccount,
  whereNoBlockBetween,
} from "../../../../apps/backend/src/modules/common/visibility.query.js";

const builder = knex({ client: "pg" });

describe("visibility query filters (ADR-055)", () => {
  afterAll(async () => {
    await builder.destroy();
  });

  it("excludes owners blocked by the viewer and owners who blocked the viewer", () => {
    const query = whereNoBlockBetween(
      builder("feed_items").select("feed_items.id"),
      "viewer-1",
      "feed_items.owner_id",
    );
    const { sql, bindings } = query.toSQL().toNative();

    expect(sql).toContain('not exists (select 1 from "user_blocks" as "visibility_blocks"');
    expect(sql).toContain('"visibility_blocks"."blocker_id" = $1');
    expect(sql).toContain("visibility_blocks.blocked_id = feed_items.owner_id");
    expect(sql).toContain('"visibility_blocks"."blocked_id" = $2');
    expect(sql).toContain("visibility_blocks.blocker_id = feed_items.owner_id");
    expect(bindings).toEqual(["viewer-1", "viewer-1"]);
  });

  it("keeps only active, not deleted owner accounts", () => {
    const query = whereActiveAccount(
      builder("workout_templates as w").join("users as u", "u.id", "w.owner_id"),
      "u",
    );
    const { sql, bindings } = query.toSQL().toNative();

    expect(sql).toContain('"u"."status" = $1');
    expect(sql).toContain('"u"."deleted_at" is null');
    expect(bindings).toEqual(["active"]);
  });

  it("returns the same builder so calls compose", () => {
    const query = builder("sessions");
    expect(whereActiveAccount(query, "users")).toBe(query);
    expect(whereNoBlockBetween(query, "viewer-1", "sessions.owner_id")).toBe(query);
  });
});
