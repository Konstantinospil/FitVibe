import type { Knex } from "knex";
import { AUTH_SECURITY_POLICY } from "../../../../apps/backend/src/config/security-policy.js";
import {
  canChangeAlias,
  getDateOfBirth,
  getUserMetrics,
  profileExists,
  setDateOfBirthIfMissing,
  updateProfileBio,
} from "../../../../apps/backend/src/modules/users/users.profile.repository.js";

jest.mock("../../../../apps/backend/src/db/connection.js", () => ({ db: jest.fn() }));

const DAY_MS = 24 * 60 * 60 * 1000;
const daysAgo = (days: number) => new Date(Date.now() - days * DAY_MS).toISOString();

type Answer = { first?: unknown; rows?: unknown[]; changed?: number };

/** A transaction whose queries take their answers in order and record what was written. */
function transaction(...answers: Answer[]) {
  const written: Array<{ kind: "insert" | "update"; values: Record<string, unknown> }> = [];
  const query = () => {
    const answer = answers.shift() ?? {};
    const builder: Record<string, jest.Mock> = {};
    for (const method of [
      "select",
      "where",
      "whereNull",
      "whereNotNull",
      "orderBy",
      "count",
      "sum",
    ]) {
      builder[method] = jest.fn(() => builder);
    }
    builder.limit = jest.fn(() => Promise.resolve(answer.rows ?? []));
    builder.first = jest.fn(() => Promise.resolve(answer.first));
    for (const kind of ["insert", "update"] as const) {
      builder[kind] = jest.fn((values: Record<string, unknown>) => {
        written.push({ kind, values });
        return Promise.resolve(answer.changed ?? 1);
      });
    }
    return builder;
  };
  const trx = Object.assign(jest.fn(query), { raw: jest.fn((sql: string) => sql) });
  return { trx: trx as unknown as Knex.Transaction, written };
}

describe("profile repository (FR-009)", () => {
  describe("alias change interval", () => {
    const interval = AUTH_SECURITY_POLICY.account.aliasChangeIntervalDays;

    it.each([
      ["an account without a profile", undefined, { allowed: true }],
      ["an alias never changed", { alias_changed_at: null }, { allowed: true }],
      [
        "a change yesterday",
        { alias_changed_at: daysAgo(1) },
        { allowed: false, daysRemaining: interval - 1 },
      ],
      ["a change one interval ago", { alias_changed_at: daysAgo(interval) }, { allowed: true }],
    ])("answers for %s", async (_name, first, expected) => {
      expect(await canChangeAlias("u1", transaction({ first }).trx)).toEqual(expected);
    });
  });

  it("updates a bio, or creates the profile that is missing", async () => {
    const existing = transaction({ first: { user_id: "u1" } });
    await updateProfileBio("u1", "Runner", existing.trx);
    expect(existing.written).toEqual([
      { kind: "update", values: expect.objectContaining({ bio: "Runner" }) },
    ]);

    const missing = transaction({ first: undefined });
    await updateProfileBio("u1", "Runner", missing.trx);
    expect(missing.written).toEqual([
      {
        kind: "insert",
        values: expect.objectContaining({ user_id: "u1", bio: "Runner", visibility: "private" }),
      },
    ]);
  });

  it("reads the date of birth and stores it only once", async () => {
    expect(
      await getDateOfBirth("u1", transaction({ first: { date_of_birth: "1990-01-01" } }).trx),
    ).toBe("1990-01-01");
    expect(await getDateOfBirth("u1", transaction({}).trx)).toBeNull();
    expect(await setDateOfBirthIfMissing("u1", "1990-01-01", transaction({}).trx)).toBe(true);
    expect(await setDateOfBirthIfMissing("u1", "1990-01-01", transaction({ changed: 0 }).trx)).toBe(
      false,
    );
  });

  it("knows whether a profile exists", async () => {
    expect(await profileExists("u1", transaction({ first: { user_id: "u1" } }).trx)).toBe(true);
    expect(await profileExists("u1", transaction({}).trx)).toBe(false);
  });

  it.each([
    ["ends today", [0, 1, 2, 4], 3],
    ["ended yesterday", [1, 2], 2],
    ["is broken", [3, 4], 0],
  ])("counts a streak that %s", async (_name, days, streak) => {
    const metrics = await getUserMetrics(
      "u1",
      transaction(
        { first: { count: "2" } },
        { first: { count: "3" } },
        { first: { count: "4" } },
        { first: { total: "50" } },
        { rows: days.map((day) => ({ completed_at: daysAgo(day) })) },
      ).trx,
    );
    expect(metrics).toEqual({
      follower_count: 2,
      following_count: 3,
      sessions_completed: 4,
      total_points: 50,
      current_streak_days: streak,
    });
  });
});
