import { it, expect, beforeAll, beforeEach } from "@jest/globals";
import request from "supertest";
import app from "../../../apps/backend/src/app.js";
import db from "../../../apps/backend/src/db/index.js";
import { seed as seedCatalogue } from "../../../apps/backend/src/db/seeds/007_measurement_catalogs.js";
import {
  ensureRolesSeeded,
  ensureUsernameColumnExists,
  truncateAll,
} from "../../setup/test-helpers.js";
import { describeWithTestDatabase } from "../../setup/db-availability.js";
import { signInNewAdministrator } from "../test-helpers/admin-session.js";
import { signInNewAthlete, type SignedInAthlete } from "../test-helpers/athlete-session.js";

type Attribute = {
  id: string;
  key: string;
  label: string;
  isVisible: boolean;
  latestValue: { valueNumber: number } | null;
};

const BIO = "/api/v1/measurements/biometrics/attributes";

/** Profile measurements on a real database: E21 (US-21.1 to US-21.4). */
describeWithTestDatabase("Integration: profile measurements", () => {
  let athlete: SignedInAthlete;
  let catalogue: Attribute[];

  const list = async (query = "") => {
    const response = await request(app).get(`${BIO}${query}`).set("Authorization", athlete.bearer);
    expect(response.status).toBe(200);
    return (response.body as { attributes: Attribute[] }).attributes;
  };
  const idOf = (key: string) => catalogue.find((attribute) => attribute.key === key)!.id;
  const record = (id: string, body: Record<string, unknown>) =>
    request(app).post(`${BIO}/${id}/values`).set("Authorization", athlete.bearer).send(body);
  const history = async (id: string) =>
    (
      (await request(app).get(`${BIO}/${id}/values`).set("Authorization", athlete.bearer)).body as {
        values: Array<{ valueNumber: number }>;
      }
    ).values.map((value) => value.valueNumber);

  /** A ratio definition, as an admin's request stores it. */
  const addRatio = async (a: string, b: string) => {
    const [row] = await db("bio_attributes")
      .insert({
        key: "waist_to_hip",
        normalized_key: "waist to hip",
        label: "Waist to hip",
        unit_type: "ratio",
        granularity: "ratio",
        measurement_system: "metric",
        is_default: true,
        derived_from_a_id: a,
        derived_from_b_id: b,
        derived_operator: "ratio",
      })
      .returning<Array<{ id: string }>>("id");
    return row.id;
  };

  beforeAll(async () => {
    await ensureUsernameColumnExists();
  });

  beforeEach(async () => {
    const { env } = await import("../../../apps/backend/src/config/env.js");
    (env as { readOnlyMode: boolean }).readOnlyMode = false;
    await truncateAll();
    await ensureRolesSeeded();
    await db("bio_attributes").del();
    await db("perf_attributes").del();
    await seedCatalogue(db);
    athlete = await signInNewAthlete(app, "measured");
    catalogue = await list("?includeHidden=true");
  });

  it("names measurements in the athlete's language and keeps edited names on reseeding", async () => {
    const waist = (attributes: Attribute[]) =>
      attributes.find((attribute) => attribute.key === "waist_circumference_cm")?.label;
    expect(waist(await list("?lang=de"))).toBe("Taillenumfang");

    await db("translations")
      .where({ language: "de", key_path: "user_attributes.waist_circumference_cm" })
      .update({ value: "Taille" });
    await seedCatalogue(db);
    expect(waist(await list("?lang=de"))).toBe("Taille");
  });

  it("keeps every recorded value, ordered by when it was measured", async () => {
    const waist = idOf("waist_circumference_cm");
    expect((await record(waist, { valueNumber: 82 })).status).toBe(201);
    expect(
      (await record(waist, { valueNumber: 85, measuredAt: "2026-01-05T12:00:00.000Z" })).status,
    ).toBe(201);

    expect(await history(waist)).toEqual([82, 85]);
    const shown = (await list()).find((attribute) => attribute.id === waist);
    expect(shown?.latestValue?.valueNumber).toBe(82);
  });

  it("refuses values out of range, in the future, malformed or for a hidden measurement", async () => {
    expect((await record("not-a-uuid", { valueNumber: 80 })).status).toBe(400);
    const waist = idOf("waist_circumference_cm");
    const tomorrow = new Date(Date.now() + 86_400_000).toISOString();
    expect((await record(waist, { valueNumber: 5 })).status).toBe(400);
    expect((await record(waist, { valueNumber: 80, measuredAt: tomorrow })).status).toBe(400);
    expect((await record(waist, { valueNumber: 80, measuredAt: "yesterday" })).status).toBe(400);

    const hide = await request(app)
      .put(`${BIO}/${waist}/visibility`)
      .set("Authorization", athlete.bearer)
      .send({ isVisible: false });
    expect(hide.status).toBe(204);
    expect((await list()).some((attribute) => attribute.id === waist)).toBe(false);
    expect((await record(waist, { valueNumber: 80 })).status).toBe(403);
    expect(await history(waist)).toEqual([]);
  });

  it("calculates a ratio from the latest sources and never stores it", async () => {
    const [waist, hip] = [idOf("waist_circumference_cm"), idOf("hip_circumference_cm")];
    const ratio = await addRatio(waist, hip);
    const ratioValue = async () =>
      (await list()).find((attribute) => attribute.id === ratio)?.latestValue?.valueNumber;

    await record(waist, { valueNumber: 80 });
    expect(await ratioValue()).toBeUndefined();
    await record(hip, { valueNumber: 100 });
    expect(await ratioValue()).toBeCloseTo(0.8, 9);
    await record(waist, { valueNumber: 90 });
    expect(await ratioValue()).toBeCloseTo(0.9, 9);

    expect((await record(ratio, { valueNumber: 1 })).status).toBe(400);
    expect(await history(waist)).toEqual([90, 80]);
  });

  it("has no ratio when the second value is zero, and dates it by the later source", async () => {
    const [waist, hip] = [idOf("waist_circumference_cm"), idOf("hip_circumference_cm")];
    // Catalogue ranges leave zero out, so allow it for this definition.
    await db("bio_attributes").where({ id: hip }).update({ min_value_metric: 0 });
    const ratio = await addRatio(waist, hip);
    const latest = async () => (await list()).find(({ id }) => id === ratio)?.latestValue;
    const later = "2026-02-05T12:00:00.000Z";

    await record(waist, { valueNumber: 80, measuredAt: later });
    expect(
      (await record(hip, { valueNumber: 0, measuredAt: "2026-01-01T12:00:00.000Z" })).status,
    ).toBe(201);
    expect(await latest()).toBeNull();

    await record(hip, { valueNumber: 100, measuredAt: "2026-01-02T12:00:00.000Z" });
    const value = (await latest()) as { valueNumber: number; measuredAt: string };
    expect(value.valueNumber).toBeCloseTo(0.8, 9);
    expect(new Date(value.measuredAt).toISOString()).toBe(later);
  });

  it("keeps a definition and its values when its label changes, and offers no deletion", async () => {
    const waist = idOf("waist_circumference_cm");
    await record(waist, { valueNumber: 82 });
    await db("translations")
      .where({ language: "en", key_path: "user_attributes.waist_circumference_cm" })
      .update({ value: "Midriff" });

    expect((await list("?lang=en")).find(({ id }) => id === waist)).toMatchObject({
      label: "Midriff",
      latestValue: { valueNumber: 82 },
    });
    expect(await history(waist)).toEqual([82]);
    const removal = await request(app)
      .delete(`${BIO}/${waist}`)
      .set("Authorization", athlete.bearer);
    expect(removal.status).toBe(404);
    expect(await history(waist)).toEqual([82]);
  });

  it("shares one weight history with the profile, and shows nobody else's values", async () => {
    await record(idOf("weight_kg"), { valueNumber: 81.5 });
    const profile = await request(app).get("/api/v1/users/me").set("Authorization", athlete.bearer);
    expect(JSON.stringify(profile.body)).toContain("81.5");

    const other = await signInNewAthlete(app, "unmeasured");
    const response = await request(app)
      .get(`${BIO}/${idOf("weight_kg")}/values`)
      .set("Authorization", other.bearer);
    expect((response.body as { values: unknown[] }).values).toEqual([]);
  });

  it("refuses a derived definition that would take the weight's key (US-21.4-AC03)", async () => {
    const admin = await signInNewAdministrator(app, "catalogue");
    const response = await request(app)
      .post(BIO)
      .set("Authorization", admin.bearer)
      .send({
        label: "Weight (kg)",
        unitType: "ratio",
        granularity: "ratio",
        measurementSystem: "metric",
        derivedOperator: "ratio",
        derivedFromAId: idOf("waist_circumference_cm"),
        derivedFromBId: idOf("hip_circumference_cm"),
      });

    expect(response.status).toBe(409);
    expect(await db("bio_attributes").where({ key: "weight_kg" })).toHaveLength(1);
  });

  it("lets only admins add definitions", async () => {
    const response = await request(app)
      .post(BIO)
      .set("Authorization", athlete.bearer)
      .send({ label: "Neck", unitType: "length", granularity: "cm", measurementSystem: "metric" });
    expect(response.status).toBe(403);
  });
});
