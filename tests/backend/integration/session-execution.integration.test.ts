import { it, expect, beforeAll, beforeEach } from "@jest/globals";
import request from "supertest";
import { v4 as uuidv4 } from "uuid";
import app from "../../../apps/backend/src/app.js";
import db from "../../../apps/backend/src/db/index.js";
import {
  ensureRolesSeeded,
  ensureUsernameColumnExists,
  truncateAll,
} from "../../setup/test-helpers.js";
import { describeWithTestDatabase } from "../../setup/db-availability.js";
import { signInNewAthlete, type SignedInAthlete } from "../test-helpers/athlete-session.js";

type SessionBody = {
  id: string;
  status: string;
  paused_at: string | null;
  paused_seconds: number;
  set_started_at: string | null;
  completion_outcome: string | null;
  exercises: Array<{
    id: string;
    status: string;
    source: string;
    order_index: number;
    block_id: string | null;
    sets: Array<{
      id: string;
      status: string;
      source: string;
      reps: number | null;
      recorded_at: string | null;
      work_sec: number | null;
    }>;
  }>;
};

/**
 * Live workout execution against real Postgres (ADR-043, #365): record, correct
 * and skip sets, add work, skip exercises, pause and resume, and finish.
 */
describeWithTestDatabase("Integration: live workout execution (ADR-043)", () => {
  let athlete: SignedInAthlete;
  let exerciseId: string;

  const api = (method: "post" | "patch" | "get", path: string, body?: object) => {
    const agent = request(app);
    const url = `/api/v1/sessions${path}`;
    const call = (
      method === "post" ? agent.post(url) : method === "patch" ? agent.patch(url) : agent.get(url)
    ).set("Authorization", athlete.bearer);
    return body ? call.send(body) : call;
  };

  const startWorkout = async () => {
    const created = await api("post", "", {
      planned_at: new Date(Date.now() - 600_000).toISOString(),
      exercises: [
        {
          order: 1,
          exercise_id: exerciseId,
          sets: [
            { order: 1, planned: { reps: 8, weight_kg: 40 } },
            { order: 2, planned: { reps: 8, weight_kg: 40 } },
          ],
        },
        { order: 2, exercise_id: exerciseId, sets: [{ order: 1, planned: { reps: 5 } }] },
      ],
    });
    expect(created.status).toBe(201);
    const started = await api("patch", `/${created.body.id}`, { status: "in_progress" });
    expect(started.status).toBe(200);
    return started.body as SessionBody;
  };

  beforeAll(async () => {
    await ensureUsernameColumnExists();
  });

  beforeEach(async () => {
    const { env } = await import("../../../apps/backend/src/config/env.js");
    (env as { readOnlyMode: boolean }).readOnlyMode = false;
    await truncateAll();
    await ensureRolesSeeded();
    athlete = await signInNewAthlete(app, "live");
    await db("exercise_types")
      .insert({ code: "strength", name: "Strength", description: "Strength training" })
      .onConflict("code")
      .ignore();
    exerciseId = uuidv4();
    await db("exercises").insert({
      id: exerciseId,
      name: "Bent-over row",
      type_code: "strength",
      owner_id: athlete.userId,
      is_public: false,
    });
  });

  it("records a set, keeps its first recorded time when corrected, and skips another", async () => {
    const session = await startWorkout();
    const [first, second] = session.exercises[0].sets;

    const recorded = await api("patch", `/${session.id}/sets/${first.id}`, {
      status: "completed",
      reps: 7,
      weight_kg: 40,
    });
    expect(recorded.status).toBe(200);
    const recordedAt = (recorded.body as SessionBody).exercises[0].sets[0].recorded_at;
    expect(recordedAt).toBeTruthy();

    const corrected = await api("patch", `/${session.id}/sets/${first.id}`, {
      status: "completed",
      reps: 8,
      weight_kg: 40,
    });
    expect((corrected.body as SessionBody).exercises[0].sets[0]).toMatchObject({
      reps: 8,
      recorded_at: recordedAt,
    });

    const skipped = await api("patch", `/${session.id}/sets/${second.id}`, { status: "skipped" });
    expect((skipped.body as SessionBody).exercises[0].sets[1]).toMatchObject({
      status: "skipped",
      reps: null,
      recorded_at: null,
    });

    const contradictory = await api("patch", `/${session.id}/sets/${second.id}`, {
      status: "skipped",
      reps: 3,
    });
    expect(contradictory.status).toBe(422);
  });

  it("records an optional heart rate and clears it when the set is skipped (issue 89)", async () => {
    const session = await startWorkout();
    const [first] = session.exercises[0].sets;

    const recorded = await api("patch", `/${session.id}/sets/${first.id}`, {
      status: "completed",
      reps: 8,
      heart_rate_bpm: 152,
    });
    expect(recorded.status).toBe(200);
    expect(recorded.body.exercises[0].sets[0]).toMatchObject({ heart_rate_bpm: 152 });

    const skipped = await api("patch", `/${session.id}/sets/${first.id}`, { status: "skipped" });
    expect(skipped.body.exercises[0].sets[0]).toMatchObject({ heart_rate_bpm: null });

    expect(
      (
        await api("patch", `/${session.id}/sets/${first.id}`, {
          status: "skipped",
          heart_rate_bpm: 120,
        })
      ).status,
    ).toBe(422);
    expect(
      (
        await api("patch", `/${session.id}/sets/${first.id}`, {
          status: "completed",
          heart_rate_bpm: 10,
        })
      ).status,
    ).toBe(400);
  });

  it("adds a set once per idempotency key, adds an exercise and skips one", async () => {
    const session = await startWorkout();
    const exerciseRow = session.exercises[0].id;
    const key = uuidv4();
    const addSet = () =>
      api("post", `/${session.id}/exercises/${exerciseRow}/sets`, { planned: { reps: 6 } }).set(
        "Idempotency-Key",
        key,
      );

    expect((await addSet()).status).toBe(201);
    const retried = await addSet();
    expect(retried.status).toBe(201);
    expect((retried.body as SessionBody).exercises[0].sets).toHaveLength(3);
    expect((retried.body as SessionBody).exercises[0].sets[2]).toMatchObject({
      status: "planned",
      source: "added",
    });

    const skipped = await api("post", `/${session.id}/exercises/${session.exercises[1].id}/skip`);
    expect((skipped.body as SessionBody).exercises[1]).toMatchObject({
      status: "skipped",
      sets: [expect.objectContaining({ status: "skipped" })],
    });

    const added = await api("post", `/${session.id}/exercises`, { exercise_id: exerciseId });
    expect(added.status).toBe(201);
    expect((added.body as SessionBody).exercises[2]).toMatchObject({
      status: "planned",
      source: "added",
      sets: [expect.objectContaining({ status: "planned", source: "added" })],
    });
  });

  it("pauses and resumes idempotently and folds an open pause into the finish", async () => {
    const session = await startWorkout();

    const paused = await api("post", `/${session.id}/pause`);
    const pausedAgain = await api("post", `/${session.id}/pause`);
    expect((pausedAgain.body as SessionBody).paused_at).toBe(
      (paused.body as SessionBody).paused_at,
    );

    await db("sessions")
      .where({ id: session.id })
      .update({ paused_at: new Date(Date.now() - 90_000).toISOString() });
    const resumed = await api("post", `/${session.id}/resume`);
    expect(resumed.body).toMatchObject({ paused_at: null });
    expect((resumed.body as SessionBody).paused_seconds).toBeGreaterThanOrEqual(89);
    const afterResume = (resumed.body as SessionBody).paused_seconds;
    expect(((await api("post", `/${session.id}/resume`)).body as SessionBody).paused_seconds).toBe(
      afterResume,
    );

    await api("post", `/${session.id}/pause`);
    await db("sessions")
      .where({ id: session.id })
      .update({ paused_at: new Date(Date.now() - 30_000).toISOString() });
    const finished = await api("patch", `/${session.id}`, {
      status: "completed",
      completion_outcome: "stopped_early",
    });
    expect(finished.body).toMatchObject({
      status: "completed",
      completion_outcome: "stopped_early",
      paused_at: null,
    });
    expect((finished.body as SessionBody).paused_seconds).toBeGreaterThanOrEqual(afterResume + 29);
  });

  it("refuses commands on a workout that is not in progress or not the athlete's", async () => {
    const session = await startWorkout();
    const setId = session.exercises[0].sets[0].id;
    await api("patch", `/${session.id}`, { status: "completed" });

    const afterFinish = await api("patch", `/${session.id}/sets/${setId}`, { status: "completed" });
    expect(afterFinish.status).toBe(409);
    expect(afterFinish.body.error.code).toBe("E.SESSION.NOT_ACTIVE");

    const other = await startWorkout();
    expect(
      (await api("patch", `/${other.id}/sets/${uuidv4()}`, { status: "skipped" })).status,
    ).toBe(404);

    const stranger = await signInNewAthlete(app, "stranger");
    const foreign = await request(app)
      .post(`/api/v1/sessions/${other.id}/pause`)
      .set("Authorization", stranger.bearer);
    expect(foreign.status).toBe(404);
  });

  describe("an exercise added now (#365)", () => {
    const addNow = (id: string) =>
      api("post", `/${id}/exercises`, { exercise_id: exerciseId, position: "now" });
    const ids = (body: unknown) => (body as SessionBody).exercises.map((exercise) => exercise.id);

    it("comes before the exercise that is due, which follows afterwards", async () => {
      const session = await startWorkout();
      const [first, second] = session.exercises;
      for (const set of first.sets) {
        await api("patch", `/${session.id}/sets/${set.id}`, { status: "completed", reps: 8 });
      }
      const added = await addNow(session.id);
      expect(added.status).toBe(201);
      const exercises = (added.body as SessionBody).exercises;
      expect(ids(added.body)).toEqual([first.id, expect.any(String), second.id]);
      expect(exercises.map((exercise) => exercise.order_index)).toEqual([1, 2, 3]);
      expect(exercises[1]).toMatchObject({ source: "added", status: "planned" });
    });

    it("stays outside a block and leaves its members together (ADR-046)", async () => {
      const created = await api("post", "", {
        planned_at: new Date(Date.now() - 600_000).toISOString(),
        blocks: [{ ref: 1, kind: "circuit", rounds: 1 }],
        exercises: [1, 2].map((order) => ({
          order,
          exercise_id: exerciseId,
          block_ref: 1,
          sets: [{ order: 1, planned: { reps: 8 } }],
        })),
      });
      expect(created.status).toBe(201);
      const { id } = created.body as SessionBody;
      const started = (await api("patch", `/${id}`, { status: "in_progress" })).body as SessionBody;
      const [first, second] = started.exercises;
      await api("patch", `/${id}/sets/${first.sets[0].id}`, { status: "completed", reps: 8 });

      const added = await addNow(id);
      expect(ids(added.body)).toEqual([expect.any(String), first.id, second.id]);
      expect((added.body as SessionBody).exercises[0].block_id).toBeNull();
    });

    it("goes to the end when nothing is due", async () => {
      const session = await startWorkout();
      for (const exercise of session.exercises) {
        await api("post", `/${session.id}/exercises/${exercise.id}/skip`);
      }
      const added = await addNow(session.id);
      expect(ids(added.body).slice(0, 2)).toEqual(ids(session));
    });

    it("refuses an unknown position", async () => {
      const session = await startWorkout();
      const refused = await api("post", `/${session.id}/exercises`, {
        exercise_id: exerciseId,
        position: "first",
      });
      expect(refused.status).toBe(400);
    });
  });

  describe("set timer (#365)", () => {
    /** Seconds until the current set starts (its rest), or since then as a negative number (+ 0: never -0). */
    const startsIn = (body: unknown) =>
      Math.round((new Date((body as SessionBody).set_started_at!).getTime() - Date.now()) / 1000) +
      0;
    const setTimer = (id: string, columns: Record<string, number>) =>
      db("sessions")
        .where({ id })
        .update(
          Object.fromEntries(
            Object.entries(columns).map(([column, secondsAgo]) => [
              column,
              new Date(Date.now() - secondsAgo * 1000).toISOString(),
            ]),
          ),
        );

    it("starts with the workout, then after the rest of a recorded set", async () => {
      const session = await startWorkout();
      expect(startsIn(session)).toBe(0);
      const [first, second] = session.exercises[0].sets;

      await setTimer(session.id, { set_started_at: 40 });
      const recorded = await api("patch", `/${session.id}/sets/${first.id}`, {
        status: "completed",
        reps: 8,
        rest_sec: 90,
      });
      expect(startsIn(recorded.body)).toBe(90);

      // Skipping the next set keeps the rest that is running.
      const skipped = await api("patch", `/${session.id}/sets/${second.id}`, {
        status: "skipped",
      });
      expect(startsIn(skipped.body)).toBe(90);
    });

    it("restarts on its own and leaves everything else alone", async () => {
      const session = await startWorkout();
      await setTimer(session.id, { set_started_at: 40 });
      const restarted = await api("post", `/${session.id}/set-timer/restart`);
      expect(restarted.status).toBe(200);
      expect(startsIn(restarted.body)).toBe(0);
      expect(restarted.body).toMatchObject({
        started_at: (session as unknown as { started_at: string }).started_at,
        paused_seconds: 0,
        exercises: session.exercises,
      });
    });

    it("isn't moved by a correction or by work added for later", async () => {
      const session = await startWorkout();
      const [first] = session.exercises[0].sets;
      await api("patch", `/${session.id}/sets/${first.id}`, { status: "completed", reps: 8 });
      await setTimer(session.id, { set_started_at: 30 });

      const corrected = await api("patch", `/${session.id}/sets/${first.id}`, {
        status: "completed",
        reps: 9,
        rest_sec: 60,
      });
      expect(startsIn(corrected.body)).toBe(-30);
      const added = await api("post", `/${session.id}/exercises`, { exercise_id: exerciseId });
      expect(startsIn(added.body)).toBe(-30);
      const later = await api("post", `/${session.id}/exercises/${session.exercises[1].id}/skip`);
      expect(startsIn(later.body)).toBe(-30);
    });

    it("leaves a pause out, and lets a rest go on during one", async () => {
      const session = await startWorkout();
      // 20 seconds into the set, then paused for 60.
      await setTimer(session.id, { set_started_at: 80, paused_at: 60 });
      expect(startsIn((await api("post", `/${session.id}/resume`)).body)).toBe(-20);
      // Paused during a rest that has 30 seconds left.
      await setTimer(session.id, { set_started_at: -30, paused_at: 60 });
      expect(startsIn((await api("post", `/${session.id}/resume`)).body)).toBe(30);
      // The rest ended during the pause: the set starts now.
      await setTimer(session.id, { set_started_at: 10, paused_at: 60 });
      expect(startsIn((await api("post", `/${session.id}/resume`)).body)).toBe(0);
    });

    it("is refused for a workout that isn't in progress", async () => {
      const session = await startWorkout();
      await api("patch", `/${session.id}`, { status: "completed" });
      expect((await api("post", `/${session.id}/set-timer/restart`)).status).toBe(409);
    });

    it("stores the time worked on the due set, and keeps it through a correction", async () => {
      const session = await startWorkout();
      const [first, second] = session.exercises[0].sets;
      const workOf = (body: unknown, setId: string) =>
        (body as SessionBody).exercises
          .flatMap((exercise) => exercise.sets)
          .find((set) => set.id === setId)!.work_sec;

      await setTimer(session.id, { set_started_at: 45 });
      const recorded = await api("patch", `/${session.id}/sets/${first.id}`, {
        status: "completed",
        reps: 8,
      });
      expect(workOf(recorded.body, first.id)).toBe(45);

      await setTimer(session.id, { set_started_at: 20 });
      const corrected = await api("patch", `/${session.id}/sets/${first.id}`, {
        status: "completed",
        reps: 9,
      });
      expect(workOf(corrected.body, first.id)).toBe(45);

      // A set recorded out of turn wasn't timed; a skipped one has no time.
      const later = session.exercises[1].sets[0];
      const ahead = await api("patch", `/${session.id}/sets/${later.id}`, {
        status: "completed",
        reps: 5,
      });
      expect(workOf(ahead.body, later.id)).toBeNull();
      const skipped = await api("patch", `/${session.id}/sets/${first.id}`, { status: "skipped" });
      expect(workOf(skipped.body, first.id)).toBeNull();
      expect(workOf(skipped.body, second.id)).toBeNull();
    });

    it("counts no work for a set recorded while its rest still ran", async () => {
      const session = await startWorkout();
      const [first] = session.exercises[0].sets;
      await setTimer(session.id, { set_started_at: -30 });
      const recorded = await api("patch", `/${session.id}/sets/${first.id}`, {
        status: "completed",
        reps: 8,
      });
      expect((recorded.body as SessionBody).exercises[0].sets[0].work_sec).toBe(0);
    });
  });

  /** Blocks take turns, round by round (ADR-069, #290). */
  describe("rounds of a block", () => {
    const REST_SEC = 15;
    const ROUND_REST_SEC = 60;
    const rounds = Array.from({ length: 2 }, (_, index) => ({
      order: index + 1,
      planned: { reps: 10, rest_sec: REST_SEC },
    }));

    const startCircuit = async (block: object) => {
      const created = await api("post", "", {
        planned_at: new Date(Date.now() - 600_000).toISOString(),
        exercises: [
          { order: 1, exercise_id: exerciseId, block_ref: 1, sets: rounds },
          { order: 2, exercise_id: exerciseId, block_ref: 1, sets: rounds },
          { order: 3, exercise_id: exerciseId, sets: [{ order: 1, planned: { reps: 5 } }] },
        ],
        blocks: [{ ref: 1, kind: "circuit", rounds: rounds.length, ...block }],
      });
      expect(created.status).toBe(201);
      const started = await api("patch", `/${created.body.id}`, { status: "in_progress" });
      const { id, exercises } = started.body as SessionBody;
      const [first, second, after] = exercises.map(({ sets }) => sets.map((set) => set.id));
      return { id, first, second, after };
    };
    /** Seconds from now until the set to do next starts, after `setId` was done. */
    const restAfter = async (id: string, setId: string) => {
      const { status, body } = await api("patch", `/${id}/sets/${setId}`, {
        status: "completed",
        reps: 10,
      });
      expect(status).toBe(200);
      const start = new Date((body as SessionBody).set_started_at!).getTime();
      return Math.round((start - Date.now()) / 1000);
    };

    it("alternates its exercises, and rests longer between rounds", async () => {
      const { id, first, second } = await startCircuit({ round_rest_sec: ROUND_REST_SEC });
      expect(await restAfter(id, first[0])).toBe(REST_SEC);
      expect(await restAfter(id, second[0])).toBe(ROUND_REST_SEC);
      expect(await restAfter(id, first[1])).toBe(REST_SEC);
      // The last round is followed by another exercise, not by another round.
      expect(await restAfter(id, second[1])).toBe(REST_SEC);
    });

    it("takes the set's own rest between rounds when the block names none", async () => {
      const { id, first, second } = await startCircuit({});
      await restAfter(id, first[0]);
      expect(await restAfter(id, second[0])).toBe(REST_SEC);
    });

    /** A page that was in the background saves its rounds late (ADR-069). */
    describe("recorded late", () => {
      const WORK_SEC = 20;
      const secondsAgo = (seconds: number) => new Date(Date.now() - seconds * 1000);
      const atWorkEnd = async (id: string, setId: string) => {
        const { status, body } = await api("patch", `/${id}/sets/${setId}`, {
          status: "completed",
          reps: 10,
          at_work_end: true,
        });
        expect(status).toBe(200);
        return body as SessionBody;
      };
      const stored = (setId: string) =>
        db("exercise_sets").where({ id: setId }).first("work_sec", "recorded_at") as Promise<{
          work_sec: number;
          recorded_at: Date;
        }>;

      it("counts the rounds and their rests from when each one ended", async () => {
        const { id, first, second } = await startCircuit({
          work_sec: WORK_SEC,
          round_rest_sec: ROUND_REST_SEC,
        });
        const start = secondsAgo(300);
        await db("sessions").where({ id }).update({ set_started_at: start.toISOString() });
        const after = (seconds: number) => start.getTime() + seconds * 1000;

        await atWorkEnd(id, first[0]);
        const later = await atWorkEnd(id, second[0]);

        const secondEnd = WORK_SEC + REST_SEC + WORK_SEC;
        expect(await stored(first[0])).toMatchObject({
          work_sec: WORK_SEC,
          recorded_at: new Date(after(WORK_SEC)),
        });
        expect(await stored(second[0])).toMatchObject({
          work_sec: WORK_SEC,
          recorded_at: new Date(after(secondEnd)),
        });
        expect(new Date(later.set_started_at!).getTime()).toBe(after(secondEnd + ROUND_REST_SEC));
      });

      it("never records a round in the future", async () => {
        const { id, first } = await startCircuit({ work_sec: WORK_SEC });
        await db("sessions")
          .where({ id })
          .update({ set_started_at: secondsAgo(5).toISOString() });
        await atWorkEnd(id, first[0]);
        const { work_sec, recorded_at } = await stored(first[0]);
        expect(work_sec).toBeLessThan(WORK_SEC);
        expect(recorded_at.getTime()).toBeLessThanOrEqual(Date.now());
      });

      it("uses the time of the request for a block without a work time", async () => {
        const { id, first } = await startCircuit({});
        await db("sessions")
          .where({ id })
          .update({ set_started_at: secondsAgo(90).toISOString() });
        await atWorkEnd(id, first[0]);
        expect((await stored(first[0])).work_sec).toBeGreaterThanOrEqual(90);
      });
    });

    it("leaves the timer alone for a set that isn't due, such as the first exercise's next round", async () => {
      const { id, first } = await startCircuit({ round_rest_sec: ROUND_REST_SEC });
      expect(await restAfter(id, first[0])).toBe(REST_SEC);
      await db("sessions").where({ id }).update({ set_started_at: new Date().toISOString() });
      expect(await restAfter(id, first[1])).toBeCloseTo(0);
    });
  });
});
