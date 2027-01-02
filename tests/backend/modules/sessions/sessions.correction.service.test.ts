import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { db } from "../../../../apps/backend/src/db/connection.js";
import { insertAudit } from "../../../../apps/backend/src/modules/common/audit.util.js";
import * as projection from "../../../../apps/backend/src/modules/points/gamification-projection.service.js";
import * as repository from "../../../../apps/backend/src/modules/sessions/sessions.repository.js";
import { correctOne } from "../../../../apps/backend/src/modules/sessions/sessions.correction.service.js";

jest.mock("../../../../apps/backend/src/modules/sessions/sessions.measure.js");
jest.mock("../../../../apps/backend/src/db/connection.js", () => ({
  db: { transaction: jest.fn() },
}));
jest.mock("../../../../apps/backend/src/modules/common/audit.util.js", () => ({
  insertAudit: jest.fn(),
}));
jest.mock("../../../../apps/backend/src/modules/points/gamification-projection.service.js", () => ({
  markGamificationStale: jest.fn(),
  scheduleGamificationReconciliation: jest.fn(),
}));
jest.mock("../../../../apps/backend/src/modules/sessions/sessions.repository.js", () => ({
  PLANNED_SET_COLUMNS: ["planned_reps"],
  getSessionWithDetails: jest.fn(),
  refreshSessionSummary: jest.fn(),
}));

type Write = { table: string; kind: "insert" | "update" | "del"; value?: unknown };

const START = "2026-12-01T08:00:00.000Z";
const completed = {
  id: "s",
  status: "completed",
  planned_at: START,
  started_at: START,
  completed_at: "2026-12-01T09:00:00.000Z",
  paused_seconds: 60,
};
const exercises = [
  { id: "squat", order_index: 1, block_id: null, source: "prescribed", has_target: false },
  { id: "round", order_index: 2, block_id: "b", source: "prescribed", has_target: false },
  { id: "extra", order_index: 3, block_id: null, source: "added", has_target: false },
];
const sets = [
  ["planned", "squat", 1, "skipped", "prescribed", true],
  ["added", "squat", 2, "completed", "added", true],
  ["in-block", "round", 1, "completed", "prescribed", false],
  ["loose", "extra", 1, "completed", "prescribed", false],
].map(([id, session_exercise_id, order_index, status, source, has_target]) => ({
  id,
  session_exercise_id,
  order_index,
  status,
  source,
  has_target,
}));

/** Answers the service's reads and records its writes; the SQL itself is tested against Postgres. */
function fakeTransaction(session: object | undefined) {
  const writes: Write[] = [];
  const trx = Object.assign(
    (name: string) => {
      const table = name.split(" ")[0];
      const rows = { session_exercises: exercises, exercise_sets: sets }[table] ?? [];
      const firsts: Record<string, unknown> = {
        sessions: session,
        exercises: { id: "press", name: "Bench Press" },
      };
      const write = (kind: Write["kind"]) => (value?: unknown) => {
        writes.push({ table, kind, value });
        return Promise.resolve(1);
      };
      const chain: Record<string, unknown> = {
        select: () => Promise.resolve(rows),
        first: () => Promise.resolve(firsts[table]),
        insert: write("insert"),
        update: write("update"),
        del: write("del"),
      };
      const nested = {
        where: () => nested,
        orWhereNull: () => nested,
        orWhere: () => nested,
      };
      for (const method of ["where", "whereNull", "whereIn", "forUpdate", "join"]) {
        chain[method] = () => chain;
      }
      chain.andWhere = (callback: (query: unknown) => void) => {
        callback(nested);
        return chain;
      };
      return chain;
    },
    { raw: (sql: string) => sql },
  );
  jest
    .mocked(db.transaction)
    .mockImplementation(((work: (value: unknown) => unknown) => work(trx)) as never);
  return writes;
}

const written = (writes: Write[], table: string, kind: Write["kind"]) =>
  writes.filter((write) => write.table === table && write.kind === kind).map(({ value }) => value);

describe("correctOne", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(repository.getSessionWithDetails).mockResolvedValue({ id: "s" } as never);
  });

  it("writes only the changes, then scores the workout again and records who did it", async () => {
    const writes = fakeTransaction(completed);
    const change = {
      performed: { started_at: "2026-11-30T08:00:00.000Z", duration_min: 30 },
      sets: [
        { id: "planned", status: "completed" as const, reps: 5 },
        { id: "added", status: "skipped" as const },
      ],
      added_sets: [{ exercise_row_id: "squat", reps: 9 }],
      added_exercises: [{ exercise_id: "press", sets: [{ reps: 6 }] }],
      removed_set_ids: ["loose"],
      removed_exercise_row_ids: ["extra"],
    };
    await expect(correctOne("me", "s", change)).resolves.toEqual({ id: "s" });

    expect(written(writes, "exercise_sets", "update")).toEqual([
      expect.objectContaining({ status: "completed", reps: 5, weight_kg: null }),
      expect.objectContaining({ status: "skipped", reps: null, recorded_at: null, work_sec: null }),
    ]);
    expect(written(writes, "exercise_sets", "insert")).toEqual([
      [expect.objectContaining({ session_exercise_id: "squat", order_index: 3, reps: 9 })],
      [expect.objectContaining({ order_index: 1, source: "added", reps: 6 })],
    ]);
    expect(written(writes, "session_exercises", "insert")).toEqual([
      expect.objectContaining({ exercise_name: "Bench Press", order_index: 4, source: "added" }),
    ]);
    expect(written(writes, "exercise_sets", "del")).toHaveLength(1);
    expect(written(writes, "session_exercises", "del")).toHaveLength(1);
    expect(written(writes, "sessions", "update")).toEqual([
      expect.objectContaining({
        started_at: "2026-11-30T08:00:00.000Z",
        planned_at: "2026-11-30T08:00:00.000Z",
        planned_duration_min: 30,
        // The minute of pauses is kept on top of the corrected length.
        completed_at: "2026-11-30T08:31:00.000Z",
        points: null,
        gamification_rebuild_required: true,
      }),
    ]);
    expect(projection.markGamificationStale).toHaveBeenCalledWith("me", true, expect.anything());
    expect(projection.scheduleGamificationReconciliation).toHaveBeenCalledWith("me", "s", true);
    expect(insertAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        actorUserId: "me",
        action: "correct",
        metadata: expect.objectContaining({ changes: change, previous_started_at: START }),
      }),
    );
  });

  it("keeps the plan of a workout that was planned for another time", async () => {
    const writes = fakeTransaction({ ...completed, planned_at: "2026-12-01T06:00:00.000Z" });
    await correctOne("me", "s", { performed: { started_at: START, duration_min: 20 } });
    expect(written(writes, "sessions", "update")).toEqual([
      expect.not.objectContaining({ planned_at: expect.anything() }),
    ]);
  });

  it.each([
    ["a missing workout", undefined, {}, "E.SESSION.NOT_FOUND"],
    ["one in progress", { ...completed, status: "in_progress" }, {}, "E.SESSION.NOT_COMPLETED"],
    ["a planned set", completed, { removed_set_ids: ["planned"] }, "E.SESSION.PLANNED_WORK"],
    ["a round of a block", completed, { removed_set_ids: ["in-block"] }, "E.SESSION.PLANNED_WORK"],
    [
      "an exercise with planned sets",
      completed,
      { removed_exercise_row_ids: ["squat"] },
      "E.SESSION.PLANNED_WORK",
    ],
    ["an unknown set", completed, { removed_set_ids: ["x"] }, "E.SESSION.SET_NOT_FOUND"],
    [
      "an unknown exercise",
      completed,
      { removed_exercise_row_ids: ["x"] },
      "E.SESSION.EXERCISE_NOT_FOUND",
    ],
    [
      "a change of an unknown set",
      completed,
      { sets: [{ id: "x", status: "skipped" as const }] },
      "E.SESSION.SET_NOT_FOUND",
    ],
    [
      "a skipped set with values",
      completed,
      { sets: [{ id: "added", status: "skipped" as const, reps: 1 }] },
      "E.SESSION.INVALID_SET",
    ],
    [
      "a set for an unknown exercise",
      completed,
      { added_sets: [{ exercise_row_id: "x" }] },
      "E.SESSION.EXERCISE_NOT_FOUND",
    ],
    [
      "another round of a block",
      completed,
      { added_sets: [{ exercise_row_id: "round" }] },
      "E.SESSION.BLOCK_ROUNDS",
    ],
    [
      "a start in the future",
      completed,
      { performed: { started_at: "2999-01-01T00:00:00.000Z", duration_min: 30 } },
      "E.SESSION.LOG_IN_FUTURE",
    ],
  ])("refuses %s", async (_case, session, change, code) => {
    fakeTransaction(session);
    await expect(correctOne("me", "s", change)).rejects.toMatchObject({ code });
    expect(insertAudit).not.toHaveBeenCalled();
    expect(projection.scheduleGamificationReconciliation).not.toHaveBeenCalled();
  });
});
