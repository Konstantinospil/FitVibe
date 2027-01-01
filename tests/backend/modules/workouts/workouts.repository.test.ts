import * as repository from "../../../../apps/backend/src/modules/workouts/workouts.repository.js";

/**
 * A stand-in for knex: every builder method is recorded and returns the builder,
 * callbacks passed to it run against the builder (so nested `where` groups are
 * built), and awaiting resolves to what the test set.
 */
type Call = { table: string | null; method: string; args: unknown[] };
const state = {
  calls: [] as Call[],
  result: undefined as unknown,
  first: undefined as unknown,
  returning: [] as unknown[],
};

function builder(table: string | null): unknown {
  const target = {};
  const proxy: unknown = new Proxy(target, {
    get(_target, prop) {
      if (prop === "then") {
        return (resolve: (value: unknown) => void, reject: (reason: unknown) => void) =>
          Promise.resolve(state.result).then(resolve, reject);
      }
      if (prop === "first") {
        return (...args: unknown[]) => {
          state.calls.push({ table, method: "first", args });
          return Promise.resolve(state.first);
        };
      }
      if (prop === "returning") {
        return (...args: unknown[]) => {
          state.calls.push({ table, method: "returning", args });
          return Promise.resolve(state.returning);
        };
      }
      return (...args: unknown[]) => {
        state.calls.push({ table, method: String(prop), args });
        for (const arg of args) {
          if (typeof arg === "function") {
            (arg as (b: unknown) => void)(builder(table));
          }
        }
        return proxy;
      };
    },
  });
  return proxy;
}

jest.mock("../../../../apps/backend/src/db/connection.js", () => {
  const db = Object.assign((table: string) => builder(table), {
    raw: (sql: string) => ({ sql }),
    transaction: (run: (trx: unknown) => unknown) =>
      run((table: string) => builder(`trx:${table}`)),
  });
  return { db };
});

const callsOf = (method: string) => state.calls.filter((call) => call.method === method);
const trx = ((table: string) => builder(`trx:${table}`)) as never;

describe("workouts repository (ADR-052)", () => {
  beforeEach(() => {
    state.calls = [];
    state.result = undefined;
    state.first = undefined;
    state.returning = [];
  });

  it("inserts a workout and returns the stored row", async () => {
    const row = { id: "w-1" };
    state.returning = [row];

    const created = await repository.insertWorkout({
      id: "w-1",
      owner_id: "u-1",
      source_session_id: "s-1",
      name: "Leg day",
      visibility: "private",
    });

    expect(created).toBe(row);
    expect(callsOf("insert")[0]).toMatchObject({ table: "workout_templates" });
  });

  it("finds active workouts by source or id, in a transaction when given one", async () => {
    state.first = { id: "w-1" };

    expect(await repository.findActiveWorkoutBySource("s-1")).toEqual({ id: "w-1" });
    expect(await repository.findActiveWorkoutById("w-1", trx)).toEqual({ id: "w-1" });

    expect(callsOf("where").map((call) => call.args[0])).toEqual([
      { source_session_id: "s-1" },
      { id: "w-1" },
    ]);
    expect(callsOf("whereNull").every((call) => call.args[0] === "archived_at")).toBe(true);
    expect(callsOf("where")[1].table).toBe("trx:workout_templates");
  });

  it("updates and archives only the owner's active workout", async () => {
    state.returning = [{ id: "w-1", name: "New" }];
    expect(await repository.updateWorkout("w-1", "u-1", { name: "New" })).toEqual({
      id: "w-1",
      name: "New",
    });
    expect(callsOf("update")[0].args[0]).toMatchObject({ name: "New" });

    state.result = [{ id: "w-1" }];
    await repository.archiveWorkout("w-1", "u-1");
    expect(callsOf("update")[1]).toMatchObject({ table: "trx:workout_templates" });
    expect(callsOf("where").map((call) => call.args[0])).toEqual([
      { id: "w-1", owner_id: "u-1" },
      { id: "w-1", owner_id: "u-1" },
    ]);
  });

  it("archives the workout of a deleted session inside the caller's transaction", async () => {
    state.result = [{ id: "w-1" }];
    await repository.archiveWorkoutsForSession("s-1", trx);
    expect(callsOf("where")[0].args[0]).toEqual({ source_session_id: "s-1" });
    expect(callsOf("update")[0]).toMatchObject({ table: "trx:workout_templates" });
  });

  it("archives nothing for a session without a workout", async () => {
    state.result = [];
    expect(await repository.archiveWorkoutsForSession("s-1", trx)).toBe(0);
    expect(callsOf("update")).toHaveLength(0);
  });

  it("refuses to archive a workout that an active program uses (ADR-081)", async () => {
    state.result = [{ id: "w-1" }];
    state.first = { id: "program-session-1" };
    await expect(repository.archiveWorkout("w-1", "u-1")).rejects.toMatchObject({
      status: 409,
      code: "E.WORKOUT.IN_USE",
    });
    expect(callsOf("forUpdate")).toHaveLength(1);
    expect(callsOf("update")).toHaveLength(0);
  });

  it("lists cards for a scope with the total, newest first", async () => {
    state.result = [{ id: "w-1" }];
    state.first = { count: "7" };

    const mine = await repository.listWorkoutCards("u-1", "mine", 20, 40);

    expect(mine).toEqual({ rows: [{ id: "w-1" }], total: 7 });
    expect(callsOf("limit")[0].args).toEqual([20]);
    expect(callsOf("offset")[0].args).toEqual([40]);
    expect(callsOf("orderBy")[0].args).toEqual(["w.created_at", "desc"]);
    // Others' workouts only when public, by active accounts, with no block either way.
    expect(callsOf("whereNotExists")).toHaveLength(1);
    expect(callsOf("whereRaw").map((call) => call.args[0])).toEqual([
      "visibility_blocks.blocked_id = w.owner_id",
      "visibility_blocks.blocker_id = w.owner_id",
    ]);

    state.calls = [];
    state.first = undefined;
    const publicList = await repository.listWorkoutCards("u-1", "public", 20, 0);
    expect(publicList.total).toBe(0);
    expect(
      callsOf("where").some((call) => call.args[0] === "w.visibility" && call.args[1] === "public"),
    ).toBe(true);
  });

  it("finds one visible card", async () => {
    state.first = { id: "w-1" };
    expect(await repository.findVisibleWorkoutCard("u-1", "w-1")).toEqual({ id: "w-1" });
    expect(callsOf("where").some((call) => call.args[0] === "w.id" && call.args[1] === "w-1")).toBe(
      true,
    );
  });

  it("counts a session's exercises", async () => {
    state.first = { count: "3" };
    expect(await repository.countSessionExercises("s-1")).toBe(3);
    state.first = undefined;
    expect(await repository.countSessionExercises("s-1")).toBe(0);
  });

  it("maps each exercise to its main Vibe", async () => {
    expect(await repository.findExerciseTypeCodes([])).toEqual(new Map());
    expect(state.calls).toHaveLength(0);

    state.result = [
      { id: "squat", main_vibe: "strength" },
      { id: "run", main_vibe: "endurance" },
    ];
    expect(await repository.findExerciseTypeCodes(["squat", "run"])).toEqual(
      new Map([
        ["squat", "strength"],
        ["run", "endurance"],
      ]),
    );
  });

  it("maps the active workout of each source session", async () => {
    expect(await repository.findActiveWorkoutsBySources([])).toEqual(new Map());

    state.result = [{ id: "w-1", name: "Leg day", source_session_id: "s-1" }];
    expect(await repository.findActiveWorkoutsBySources(["s-1", "s-2"])).toEqual(
      new Map([["s-1", { id: "w-1", name: "Leg day" }]]),
    );
  });
});
