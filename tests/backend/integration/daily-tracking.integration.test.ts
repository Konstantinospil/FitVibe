import { it, expect, describe, beforeAll, beforeEach, afterEach, jest } from "@jest/globals";
import request from "supertest";
import app from "../../../apps/backend/src/app.js";
import db from "../../../apps/backend/src/db/index.js";
import {
  down as undoFastingExercise,
  up as deleteFastingExercise,
} from "../../../apps/backend/src/db/migrations/202612240002_delete_fasting_exercise.js";
import { seed as seedMeasurements } from "../../../apps/backend/src/db/seeds/007_measurement_catalogs.js";
import { dispatchFastReminder } from "../../../apps/backend/src/modules/fasts/fasts.reminder.service.js";
import { TRACKING_CONSENT_VERSION } from "../../../apps/backend/src/modules/consent/tracking-consent.schemas.js";
import { queueService } from "../../../apps/backend/src/jobs/services/queue.factory.js";
import { collectUserData } from "../../../apps/backend/src/modules/users/users.export.service.js";
import { executeAccountDeletion } from "../../../apps/backend/src/modules/users/dsr.service.js";
import { mailerService } from "../../../apps/backend/src/services/mailer.service.js";
import {
  ensureRolesSeeded,
  ensureUsernameColumnExists,
  truncateAll,
} from "../../setup/test-helpers.js";
import { describeWithTestDatabase } from "../../setup/db-availability.js";
import { signInNewAthlete, type SignedInAthlete } from "../test-helpers/athlete-session.js";

const HOUR_MS = 60 * 60 * 1000;
const FASTING_EXERCISE_ID = "e0600000-0000-4000-8000-000000000049";
const MINOR_DATE_OF_BIRTH = `${new Date().getUTCFullYear() - 15}-01-01`;

const hoursAgo = (hours: number) => new Date(Date.now() - hours * HOUR_MS).toISOString();
const dayFromNow = (days: number) =>
  new Date(Date.now() + days * 24 * HOUR_MS).toISOString().slice(0, 10);

/** FR-018 on a real database (E25). */
describeWithTestDatabase("Integration: daily tracking", () => {
  let athlete: SignedInAthlete;

  type Verb = "get" | "post" | "put" | "patch" | "delete";
  const call = (verb: Verb, path: string, body?: object, bearer = athlete.bearer) => {
    const pending = request(app)[verb](`/api/v1${path}`).set("Authorization", bearer);
    return body ? pending.send(body) : pending;
  };

  const CONSENT = "/consent/daily-tracking";
  const consent = async (bearer?: string) =>
    expect(
      (await call("post", CONSENT, { version: TRACKING_CONSENT_VERSION }, bearer)).status,
    ).toBe(200);

  beforeAll(async () => {
    await ensureUsernameColumnExists();
  });

  beforeEach(async () => {
    await truncateAll();
    await ensureRolesSeeded();
    athlete = await signInNewAthlete(app, "tracker");
    await consent();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe("Journal", () => {
    const list = async (from: string, to: string, bearer?: string) =>
      (await call("get", `/journal?from=${from}&to=${to}`, undefined, bearer)).body.entries;

    it("keeps one entry per day, also for simultaneous saves (US-25.1-AC01)", async () => {
      const day = dayFromNow(-1);
      const saves = await Promise.all(
        [1, 2, 3, 4, 5].map((mood) => call("put", `/journal/${day}`, { mood })),
      );
      expect(saves.map((save) => save.status)).toEqual([200, 200, 200, 200, 200]);
      const last = await call("put", `/journal/${day}`, { stress: 2, sleepQuality: 4 });

      expect(last.body.entry).toEqual({ date: day, mood: null, stress: 2, sleepQuality: 4 });
      expect(await list(day, day)).toEqual([last.body.entry]);
      expect((await call("delete", `/journal/${day}`)).status).toBe(204);
      expect(await list(day, day)).toEqual([]);
    });

    it.each([
      ["an empty entry", dayFromNow(-1), {}],
      ["a value below the scale", dayFromNow(-1), { mood: 0 }],
      ["a value above the scale", dayFromNow(-1), { stress: 6 }],
      ["a fraction", dayFromNow(-1), { sleepQuality: 2.5 }],
      ["an unknown field", dayFromNow(-1), { mood: 3, note: "x" }],
      ["a day that doesn't exist", "2026-02-30", { mood: 3 }],
      ["a day that has begun nowhere", dayFromNow(2), { mood: 3 }],
    ])("refuses %s", async (_case, day, body) => {
      expect((await call("put", `/journal/${day}`, body)).status).toBe(400);
    });

    it("shows entries to their athlete only (US-25.1-AC02)", async () => {
      const day = dayFromNow(-1);
      await call("put", `/journal/${day}`, { mood: 5 });
      const other = await signInNewAthlete(app, "other");

      expect(await list(day, day, other.bearer)).toEqual([]);
      await call("delete", `/journal/${day}`, undefined, other.bearer);
      expect(await list(day, day)).toHaveLength(1);
      expect((await request(app).get(`/api/v1/journal?from=${day}&to=${day}`)).status).toBe(401);
    });

    it("refuses a range longer than a calendar page", async () => {
      expect((await call("get", "/journal?from=2025-01-01&to=2026-01-01")).status).toBe(400);
    });
  });

  describe("Fasting", () => {
    const start = (body: object = {}, bearer?: string) => call("post", "/fasts", body, bearer);

    it("starts, survives, ends and lists a fast (US-25.3-AC01)", async () => {
      const started = await start({ startedAt: hoursAgo(5) });
      expect(started.status).toBe(201);
      const { id } = started.body.fast;
      expect((await call("get", "/fasts/running")).body.fast).toEqual(started.body.fast);

      const ended = await call("post", `/fasts/${id}/end`);
      expect(ended.body.fast.endedAt).not.toBeNull();
      expect((await call("post", `/fasts/${id}/end`)).body.fast).toEqual(ended.body.fast);
      expect((await call("get", "/fasts/running")).body.fast).toBeNull();
      expect((await call("get", "/fasts")).body).toEqual({
        data: [ended.body.fast],
        total: 1,
        limit: 10,
        offset: 0,
      });
    });

    it("allows one running fast, also for simultaneous starts", async () => {
      const statuses = (await Promise.all([start(), start(), start()])).map((r) => r.status);
      expect(statuses.sort()).toEqual([201, 409, 409]);
    });

    it("refuses times that can't be right", async () => {
      expect((await start({ startedAt: hoursAgo(-1) })).body.error.code).toBe("FAST_IN_FUTURE");
      const { id } = (await start({ startedAt: hoursAgo(10) })).body.fast;
      const change = async (body: object) => {
        const response = await call("patch", `/fasts/${id}`, body);
        return [response.status, response.body.error?.code];
      };
      expect(await change({ endedAt: hoursAgo(11) })).toEqual([422, "FAST_ENDS_BEFORE_START"]);
      expect(await change({ endedAt: hoursAgo(-1) })).toEqual([422, "FAST_IN_FUTURE"]);
      expect(await change({ endedAt: hoursAgo(4) })).toEqual([200, undefined]);
      expect((await start({ startedAt: hoursAgo(6) })).body.error.code).toBe("FAST_OVERLAPS");
      expect((await start({ startedAt: hoursAgo(3) })).status).toBe(201);
      expect(await change({ endedAt: hoursAgo(2) })).toEqual([422, "FAST_OVERLAPS"]);
    });

    it("finds a fast on every day it touches", async () => {
      const { id } = (await start({ startedAt: hoursAgo(30) })).body.fast;
      const inRange = async (from: number, to: number) =>
        (await call("get", `/fasts/range?from=${hoursAgo(from)}&to=${hoursAgo(to)}`)).body.fasts
          .length;
      expect(await inRange(40, 29)).toBe(1);
      expect(await inRange(10, 0)).toBe(1);
      await call("patch", `/fasts/${id}`, { endedAt: hoursAgo(20) });
      expect(await inRange(10, 0)).toBe(0);
    });

    it("doesn't touch the next day when it ends at midnight", async () => {
      const midnight = "2026-01-02T00:00:00.000Z";
      const { id } = (await start({ startedAt: "2026-01-01T08:00:00.000Z" })).body.fast;
      await call("patch", `/fasts/${id}`, { endedAt: midnight });
      const touching = async (from: string, to: string) =>
        (await call("get", `/fasts/range?from=${from}&to=${to}`)).body.fasts.length;
      expect(await touching("2026-01-01T00:00:00.000Z", "2026-01-01T23:59:59.999Z")).toBe(1);
      expect(await touching(midnight, "2026-01-02T23:59:59.999Z")).toBe(0);
    });

    it("is closed to other athletes' fasts", async () => {
      const { id } = (await start()).body.fast;
      const other = await signInNewAthlete(app, "other");
      expect((await call("post", `/fasts/${id}/end`, undefined, other.bearer)).status).toBe(404);
      expect((await call("delete", `/fasts/${id}`, undefined, other.bearer)).status).toBe(404);
      expect((await call("delete", `/fasts/${id}`)).status).toBe(204);
    });

    it.each([
      ["a minor", MINOR_DATE_OF_BIRTH],
      ["an account without a date of birth", null],
    ])("is refused for %s on every endpoint (US-25.3-AC02)", async (_case, dateOfBirth) => {
      const { bearer } = await signInNewAthlete(app, "restricted", { dateOfBirth });
      const id = "11111111-1111-4111-8111-111111111111";
      const range = `from=${hoursAgo(5)}&to=${hoursAgo(0)}`;
      const responses = await Promise.all([
        start({}, bearer),
        call("get", "/fasts", undefined, bearer),
        call("get", "/fasts/running", undefined, bearer),
        call("get", `/fasts/range?${range}`, undefined, bearer),
        call("patch", `/fasts/${id}`, { endedAt: hoursAgo(1) }, bearer),
        call("post", `/fasts/${id}/end`, undefined, bearer),
        call("delete", `/fasts/${id}`, undefined, bearer),
      ]);
      for (const response of responses) {
        expect([response.status, response.body.error.code]).toEqual([403, "E.USER.AGE_RESTRICTED"]);
      }
    });

    it("hides earlier fasts when the date of birth turns out to be a minor's", async () => {
      await start();
      await db("profiles")
        .where({ user_id: athlete.userId })
        .update({ date_of_birth: MINOR_DATE_OF_BIRTH });
      expect((await call("get", "/fasts/running")).status).toBe(403);
      expect(await db("fasts").where({ user_id: athlete.userId })).toHaveLength(1);
    });
  });

  describe("Reminder after 24 hours (US-25.3-AC03)", () => {
    const later = (hours: number) => new Date(Date.now() + hours * HOUR_MS);
    const startFast = async (startedAt?: string) =>
      (await call("post", "/fasts", startedAt ? { startedAt } : {})).body.fast.id as string;

    it("queues the reminder for the time that is left", async () => {
      const enqueue = jest.spyOn(queueService, "enqueue").mockResolvedValue(undefined);
      const fastId = await startFast(hoursAgo(4));
      const [job] = enqueue.mock.calls[0];
      expect(job).toMatchObject({ name: "fasting.reminder.dispatch", payload: { fastId } });
      expect(Math.round(job.delayMs! / HOUR_MS)).toBe(20);

      await call("patch", `/fasts/${fastId}`, { startedAt: hoursAgo(1) });
      expect(Math.round(enqueue.mock.calls[1][0].delayMs! / HOUR_MS)).toBe(23);
      await call("patch", `/fasts/${fastId}`, { startedAt: hoursAgo(30) });
      expect(enqueue).toHaveBeenCalledTimes(2);
    });

    it("sends one email in the athlete's language and leaves the fast running", async () => {
      const send = jest.spyOn(mailerService, "send").mockResolvedValue(undefined);
      await db("users").where({ id: athlete.userId }).update({ preferred_lang: "de" });
      const fastId = await startFast();

      expect(await dispatchFastReminder({ fastId }, later(23.9))).toBe("not_due");
      expect(await dispatchFastReminder({ fastId }, later(24.1))).toBe("sent");
      expect(await dispatchFastReminder({ fastId }, later(24.2))).toBe("not_due");

      expect(send).toHaveBeenCalledTimes(1);
      const [mail] = send.mock.calls[0];
      expect(mail.subject).toBe("Eine Erinnerung von FitVibe");
      expect(mail.text).toContain("24 Stunden");
      expect((await call("get", "/fasts/running")).body.fast.id).toBe(fastId);
    });

    it("stays silent once the fast was ended, deleted or moved", async () => {
      const send = jest.spyOn(mailerService, "send").mockResolvedValue(undefined);
      const fastId = await startFast(hoursAgo(5));
      await call("patch", `/fasts/${fastId}`, { startedAt: hoursAgo(1) });
      expect(await dispatchFastReminder({ fastId }, later(19.5))).toBe("not_due");
      await call("post", `/fasts/${fastId}/end`);
      expect(await dispatchFastReminder({ fastId }, later(30))).toBe("not_due");
      await call("delete", `/fasts/${fastId}`);
      expect(await dispatchFastReminder({ fastId }, later(30))).toBe("not_due");
      expect(send).not.toHaveBeenCalled();
    });

    it("tries again after a failed send", async () => {
      const send = jest
        .spyOn(mailerService, "send")
        .mockRejectedValueOnce(new Error("SMTP down"))
        .mockResolvedValue(undefined);
      const fastId = await startFast();
      await expect(dispatchFastReminder({ fastId }, later(25))).rejects.toThrow("SMTP down");
      expect(await dispatchFastReminder({ fastId }, later(25))).toBe("sent");
      expect(send).toHaveBeenCalledTimes(2);
    });

    it("sends nothing to an account that is no longer an adult's", async () => {
      const send = jest.spyOn(mailerService, "send").mockResolvedValue(undefined);
      const fastId = await startFast();
      await db("profiles").where({ user_id: athlete.userId }).update({ date_of_birth: null });
      expect(await dispatchFastReminder({ fastId }, later(25))).toBe("no_recipient");
      expect(send).not.toHaveBeenCalled();
    });
  });

  it("exports and erases Journal entries and fasts (US-25.1-AC02)", async () => {
    const day = dayFromNow(-1);
    await call("put", `/journal/${day}`, { mood: 4 });
    await call("post", "/fasts", {});

    const { dailyTracking } = await collectUserData(athlete.userId);
    expect(dailyTracking.journal).toEqual([expect.objectContaining({ entry_date: day, mood: 4 })]);
    expect(dailyTracking.fasts).toHaveLength(1);
    expect(dailyTracking.consents).toEqual([
      expect.objectContaining({ purpose: "daily_tracking", withdrawn_at: null }),
    ]);

    await db("users").where({ id: athlete.userId }).update({ status: "pending_deletion" });
    await executeAccountDeletion(athlete.userId);
    expect(await db("journal_entries")).toEqual([]);
    expect(await db("fasts")).toEqual([]);
    expect(await db("user_consents")).toEqual([]);
  });

  describe("Consent (US-25.5)", () => {
    const day = dayFromNow(-1);
    const weightFile = { content: `date,weight\n${day},80`, unit: "kg", timeZone: "UTC" };
    const answer = async (pending: ReturnType<typeof call>) => {
      const { status, body } = await pending;
      return [status, body.error?.code];
    };
    const status = async (bearer?: string) =>
      (await call("get", CONSENT, undefined, bearer)).body.consent;
    const withdraw = () => call("delete", CONSENT);
    /** Every way to create or change the data the consent covers. */
    const changes = (bearer: string, fastId = "11111111-1111-4111-8111-111111111111") => [
      call("put", `/journal/${day}`, { mood: 3 }, bearer),
      call("post", "/fasts", {}, bearer),
      call("patch", `/fasts/${fastId}`, { startedAt: hoursAgo(2) }, bearer),
      call("post", `/fasts/${fastId}/end`, undefined, bearer),
      call("post", "/measurements/weight-import/preview", weightFile, bearer),
      call("post", "/measurements/weight-import", weightFile, bearer),
    ];

    beforeEach(async () => {
      await db("bio_attributes").del();
      await seedMeasurements(db);
    });

    it("refuses every change without it and keeps nothing (AC02)", async () => {
      const { bearer, userId } = await signInNewAthlete(app, "undecided");
      const [fast] = await db("fasts")
        .insert({ user_id: userId, started_at: hoursAgo(5) })
        .returning<Array<{ id: string }>>("id");
      expect(await status(bearer)).toEqual({
        given: false,
        givenAt: null,
        eligible: true,
        minimumAgeYears: 13,
      });
      for (const change of changes(bearer, fast.id)) {
        expect(await answer(change)).toEqual([403, "E.CONSENT.REQUIRED"]);
      }
      expect(await db("journal_entries").where({ user_id: userId })).toEqual([]);
      expect(await db("bio_attribute_values").where({ user_id: userId })).toEqual([]);
      expect(await db("fasts").where({ user_id: userId, ended_at: null })).toHaveLength(1);

      // Reading and deleting stay open.
      expect((await call("get", "/fasts/running", undefined, bearer)).status).toBe(200);
      expect((await call("delete", `/fasts/${fast.id}`, undefined, bearer)).status).toBe(204);
      expect((await call("delete", `/journal/${day}`, undefined, bearer)).status).toBe(204);
    });

    it("counts only for the current text (AC02)", async () => {
      expect(await answer(call("post", CONSENT, { version: "2020-01-01" }))).toEqual([
        409,
        "E.CONSENT.VERSION_OUTDATED",
      ]);
      expect((await call("post", CONSENT, {})).status).toBe(400);
      await db("user_consents").update({ text_version: "2020-01-01" });
      expect(await status()).toMatchObject({ given: false });
      expect(await answer(call("put", `/journal/${day}`, { mood: 3 }))).toEqual([
        403,
        "E.CONSENT.REQUIRED",
      ]);
    });

    it("needs a sign-in", async () => {
      expect((await request(app).get(`/api/v1${CONSENT}`)).status).toBe(401);
    });

    it("deletes entries, fasts and imported weights, not typed ones (AC03)", async () => {
      const other = await signInNewAthlete(app, "other");
      await consent(other.bearer);
      for (const bearer of [athlete.bearer, other.bearer]) {
        await call("put", `/journal/${day}`, { mood: 4 }, bearer);
        await call("post", "/fasts", {}, bearer);
        await call("post", "/measurements/weight-import", weightFile, bearer);
      }
      const attribute = await db("bio_attributes").where({ normalized_key: "weight" }).first("id");
      const typed = await call(
        "post",
        `/measurements/biometrics/attributes/${attribute.id}/values`,
        { valueNumber: 79 },
      );
      expect(typed.status).toBe(201);

      expect((await withdraw()).status).toBe(204);
      const left = async (userId: string) => ({
        entries: (await db("journal_entries").where({ user_id: userId })).length,
        fasts: (await db("fasts").where({ user_id: userId })).length,
        weights: (await db("bio_attribute_values").where({ user_id: userId })).map((row) =>
          Number(row.value_number),
        ),
      });
      expect(await left(athlete.userId)).toEqual({ entries: 0, fasts: 0, weights: [79] });
      expect(await left(other.userId)).toEqual({ entries: 1, fasts: 1, weights: [80] });
      expect(await status()).toMatchObject({ given: false, givenAt: null });
      expect((await withdraw()).status).toBe(204);
    });

    it("leaves nothing behind when saving and withdrawing at once (AC02)", async () => {
      for (let round = 0; round < 4; round += 1) {
        await consent();
        const [withdrawal] = await Promise.all([
          withdraw(),
          call("put", `/journal/${day}`, { mood: 5 }),
          call("put", `/journal/${dayFromNow(-2)}`, { mood: 5 }),
          call("post", "/fasts", {}),
          call("post", "/measurements/weight-import", weightFile),
        ]);
        expect(withdrawal.status).toBe(204);
        expect(await db("journal_entries")).toEqual([]);
        expect(await db("fasts")).toEqual([]);
        expect(await db("bio_attribute_values")).toEqual([]);
      }
    });

    it("is open from 13 with a date of birth (AC04)", async () => {
      const thirteen = `${new Date().getUTCFullYear() - 13}-01-01`;
      const twelve = `${new Date().getUTCFullYear() - 12}-01-01`;
      const young = await signInNewAthlete(app, "young", { dateOfBirth: thirteen });
      await consent(young.bearer);
      expect((await call("put", `/journal/${day}`, { mood: 3 }, young.bearer)).status).toBe(200);
      // Fasting stays for adults.
      expect(await answer(call("post", "/fasts", {}, young.bearer))).toEqual([
        403,
        "E.USER.AGE_RESTRICTED",
      ]);

      await db("profiles").where({ user_id: young.userId }).update({ date_of_birth: twelve });
      expect(await status(young.bearer)).toMatchObject({ eligible: false });
      expect(await answer(call("put", `/journal/${day}`, { mood: 3 }, young.bearer))).toEqual([
        403,
        "E.USER.AGE_RESTRICTED",
      ]);

      const { bearer } = await signInNewAthlete(app, "undated", { dateOfBirth: null });
      expect(await status(bearer)).toEqual({
        given: false,
        givenAt: null,
        eligible: false,
        minimumAgeYears: 13,
      });
      expect(
        await answer(call("post", CONSENT, { version: TRACKING_CONSENT_VERSION }, bearer)),
      ).toEqual([403, "E.USER.AGE_RESTRICTED"]);
    });

    it("keeps every consent and withdrawal, audited without values (AC05)", async () => {
      const first = await status();
      await Promise.all([consent(), consent()]);
      expect(await status()).toEqual(first);
      await call("put", `/journal/${day}`, { mood: 1 });
      await withdraw();
      await consent();

      const history = await db("user_consents")
        .where({ user_id: athlete.userId })
        .orderBy("given_at");
      expect(history.map((row) => row.withdrawn_at !== null)).toEqual([true, false]);
      const audits = await db("audit_log")
        .where({ actor_user_id: athlete.userId, entity_type: "user_consent" })
        .orderBy("created_at");
      expect(audits.map((entry) => entry.action)).toEqual([
        "consent_given",
        "consent_withdrawn",
        "consent_given",
      ]);
      for (const { metadata } of audits) {
        expect(metadata).toEqual({ purpose: "daily_tracking", version: TRACKING_CONSENT_VERSION });
      }
    });
  });

  describe("Weight import (US-25.2)", () => {
    const zone = "Pacific/Auckland";
    const file = (rows: string[], header = "date,weight") => [header, ...rows].join("\n");
    const send = (content: string, options: object = {}, path = "/measurements/weight-import") =>
      call("post", path, { content, unit: "kg", timeZone: zone, ...options });
    const weights = async () =>
      (
        await db("bio_attribute_values")
          .where({ user_id: athlete.userId })
          .orderBy("measured_at")
          .select(
            "value_number",
            db.raw("to_char(measured_at AT TIME ZONE ?, 'YYYY-MM-DD HH24:MI') AS at", [zone]),
          )
      ).map((row) => [row.at, Number(row.value_number)]);

    beforeEach(async () => {
      await db("bio_attributes").del();
      await seedMeasurements(db);
    });

    it("names every row it can't import and saves nothing in the preview", async () => {
      const content = file([
        "2026-01-01,80.5",
        "2026-01-02,",
        "2026-02-30,80",
        `${dayFromNow(3)},80`,
        "2026-01-01,81",
        "2026-01-03,heavy",
        "2026-01-04,9000",
        "",
        '"2026-01-05","79"',
      ]);
      const preview = await send(content, {}, "/measurements/weight-import/preview");
      expect(preview.body).toEqual({
        ready: 2,
        alreadyRecorded: 0,
        errors: [
          { line: 3, reason: "missing_value" },
          { line: 4, reason: "invalid_date" },
          { line: 5, reason: "future_date" },
          { line: 6, reason: "duplicate_date" },
          { line: 7, reason: "not_a_number" },
          { line: 8, reason: "out_of_range" },
        ],
      });
      expect(await weights()).toEqual([]);
    });

    it("records at noon of the athlete's day, and importing twice changes nothing", async () => {
      const content = file(["2026-01-01;80,5;x", "2026-01-02;81;y"], "\uFEFFDate;Weight;Note");
      const both = await Promise.all([send(content), send(content)]);
      expect(both.map((response) => response.body.ready).sort()).toEqual([0, 2]);
      expect((await send(content)).body).toEqual({ ready: 0, alreadyRecorded: 2, errors: [] });
      expect(await weights()).toEqual([
        ["2026-01-01 12:00", 80.5],
        ["2026-01-02 12:00", 81],
      ]);
    });

    it("saves nothing when one row fails halfway (US-25.2-AC02)", async () => {
      await db.raw(`
        CREATE FUNCTION fail_on_heavy() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          IF NEW.value_number = 99 THEN RAISE EXCEPTION 'forced failure'; END IF;
          RETURN NEW;
        END $$`);
      await db.raw(`
        CREATE TRIGGER fail_on_heavy BEFORE INSERT ON bio_attribute_values
        FOR EACH ROW EXECUTE FUNCTION fail_on_heavy()`);
      try {
        const failed = await send(file(["2026-01-01,80", "2026-01-02,99", "2026-01-03,81"]));
        expect(failed.status).toBe(500);
        expect(await weights()).toEqual([]);
      } finally {
        await db.raw("DROP FUNCTION fail_on_heavy() CASCADE");
      }
    });

    it("keeps a weight that is already recorded for the day", async () => {
      await send(file(["2026-01-01,80"]));
      const again = await send(file(["2026-01-01,90", "2026-01-02,176.37"]), { unit: "lb" });
      expect(again.body).toMatchObject({ ready: 1, alreadyRecorded: 1 });
      const stored = await weights();
      expect(stored[0]).toEqual(["2026-01-01 12:00", 80]);
      expect(stored[1][1]).toBeCloseTo(80, 2);
    });

    it.each([
      ["other columns", "day,kilos\n2026-01-01,80", "WEIGHT_IMPORT_COLUMNS"],
      ["no rows", "date,weight\n", "WEIGHT_IMPORT_EMPTY"],
      ["too many rows", file(Array(2001).fill("2026-01-01,80")), "WEIGHT_IMPORT_TOO_LONG"],
    ])("refuses a file with %s", async (_case, content, code) => {
      const response = await send(content);
      expect([response.status, response.body.error.code]).toEqual([400, code]);
    });

    it("reads measurements by day and up to a day (US-25.1-AC03)", async () => {
      await send(file(["2026-01-01,80", "2026-01-10,82"]));
      const range = "from=2025-12-31T11:00:00Z&to=2026-01-05T00:00:00Z";
      const inRange = await call("get", `/measurements/values?${range}&lang=de`);
      expect(inRange.body.values).toEqual([
        expect.objectContaining({ key: "weight_kg", valueNumber: 80 }),
      ]);

      const asOf = await call(
        "get",
        "/measurements/biometrics/attributes?asOf=2026-01-05T00:00:00Z",
      );
      const weight = asOf.body.attributes.find(
        (attribute: { normalizedKey: string }) => attribute.normalizedKey === "weight",
      );
      expect(weight.latestValue.valueNumber).toBe(80);
    });
  });

  describe("Workouts in the calendar and the deleted fasting exercise", () => {
    const log = async (sets: Array<{ exerciseId: string; status: string }>, plannedAt: string) => {
      const [session] = await db("sessions")
        .insert({
          owner_id: athlete.userId,
          title: "Logged",
          planned_at: plannedAt,
          completed_at: plannedAt,
          status: "completed",
          visibility: "private",
        })
        .returning<Array<{ id: string }>>("id");
      for (const [index, { exerciseId, status }] of sets.entries()) {
        const [entry] = await db("session_exercises")
          .insert({ session_id: session.id, exercise_id: exerciseId, order_index: index })
          .returning<Array<{ id: string }>>("id");
        await db("exercise_sets").insert({
          session_exercise_id: entry.id,
          order_index: 0,
          reps: 5,
          status,
        });
      }
      return session.id;
    };
    const addExercise = async (name: string, type: string, muscle: string | null) => {
      await db("exercise_types")
        .insert({ code: type, name: type, description: type })
        .onConflict("code")
        .ignore();
      const [row] = await db("exercises")
        .insert({ name, type_code: type, muscle_group: muscle, tags: "[]", is_public: true })
        .returning<Array<{ id: string }>>("id");
      return row.id;
    };

    it("marks cardio and body areas from completed sets only (US-25.4-AC01)", async () => {
      const squat = await addExercise("Running squat", "strength", "legs");
      const row = await addExercise("Row", "cardio", "back");
      const odd = await addExercise("Odd one", "strength", "left toe");
      const first = await log(
        [
          { exerciseId: squat, status: "completed" },
          { exerciseId: squat, status: "completed" },
          { exerciseId: odd, status: "completed" },
          { exerciseId: row, status: "skipped" },
        ],
        "2026-01-10T10:00:00Z",
      );
      const second = await log([{ exerciseId: row, status: "completed" }], "2026-01-11T10:00:00Z");
      await log([{ exerciseId: row, status: "skipped" }], "2026-01-12T10:00:00Z");

      const marks = await call(
        "get",
        "/sessions/marks?from=2026-01-01T00:00:00Z&to=2026-01-31T00:00:00Z",
      );
      expect(marks.body.marks).toEqual([
        {
          sessionId: first,
          plannedAt: "2026-01-10T10:00:00.000Z",
          cardio: false,
          bodyAreas: { legs: 2, other: 1 },
        },
        {
          sessionId: second,
          plannedAt: "2026-01-11T10:00:00.000Z",
          cardio: true,
          bodyAreas: { back: 1 },
        },
      ]);
    });

    it("leaves a logged fast in its workout, by name, when the exercise goes", async () => {
      await db("exercise_types")
        .insert({ code: "regeneration", name: "Regeneration", description: "Recovery" })
        .onConflict("code")
        .ignore();
      await undoFastingExercise(db);
      const session = await log(
        [{ exerciseId: FASTING_EXERCISE_ID, status: "completed" }],
        "2026-01-10T10:00:00Z",
      );
      await deleteFastingExercise(db);

      expect(await db("exercises").where({ id: FASTING_EXERCISE_ID })).toEqual([]);
      const detail = await call("get", `/sessions/${session}`);
      expect(detail.status).toBe(200);
      expect(detail.body.exercises[0]).toMatchObject({
        exercise_id: null,
        exercise_name: "Intermittent Fasting Window",
      });
    });

    it("keeps a fast running through a workout and out of points (US-25.3-AC04)", async () => {
      const before = (await call("post", "/fasts", { startedAt: hoursAgo(3) })).body.fast;
      const session = await call("post", "/sessions", {
        title: "During a fast",
        planned_at: new Date().toISOString(),
        exercises: [],
      });
      expect(session.status).toBe(201);
      await call("patch", `/sessions/${session.body.id}`, { status: "in_progress" });
      await call("delete", `/sessions/${session.body.id}`);

      expect((await call("get", "/fasts/running")).body.fast).toEqual(before);
      expect(await db("user_points").where({ user_id: athlete.userId })).toEqual([]);
      expect(await db("session_intake_entries")).toEqual([]);
    });
  });
});
