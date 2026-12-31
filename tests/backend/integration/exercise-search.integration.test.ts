/** Personal exercises and the search in the catalogue (US-2.1-AC01, US-2.2). */
import request from "supertest";
import app from "../../../apps/backend/src/app.js";
import db from "../../../apps/backend/src/db/index.js";
import { describeWithTestDatabase } from "../../setup/db-availability.js";
import {
  ensureRolesSeeded,
  ensureUsernameColumnExists,
  truncateAll,
} from "../../setup/test-helpers.js";
import { signInNewAthlete, type SignedInAthlete } from "../test-helpers/athlete-session.js";

const EXERCISES = "/api/v1/exercises";
/** US-2.1-AC01 */
const SAVE_BUDGET_MS = 500;
const SAVES = 5;
/** US-2.2-AC01 */
const PAGE = { default: 20, max: 100 };

const LUNGE = {
  name: "Split Lunge",
  measure: "repetition",
  main_vibe: "strength",
  main_body_part: "legs",
  equipment: ["dumbbell"],
  description_en: "Back knee to the floor.",
};

describeWithTestDatabase("Integration: exercises and their search", () => {
  let athlete: SignedInAthlete;
  let other: SignedInAthlete;

  const create = (body: object, bearer = athlete.bearer) =>
    request(app).post(EXERCISES).set("Authorization", bearer).send(body);
  const search = async (query: Record<string, string>) => {
    const response = await request(app)
      .get(EXERCISES)
      .query(query)
      .set("Authorization", other.bearer);
    expect(response.status).toBe(200);
    return response.body as { data: Array<{ name: string }>; total: number; limit: number };
  };
  const names = async (query: Record<string, string>) =>
    (await search(query)).data.map(({ name }) => name);

  beforeAll(ensureUsernameColumnExists);

  beforeEach(async () => {
    await truncateAll();
    await ensureRolesSeeded();
    athlete = await signInNewAthlete(app, "owner");
    other = await signInNewAthlete(app, "searcher");
  }, 60_000);

  it("saves an exercise with every field within 500 ms (US-2.1-AC01)", async () => {
    const durations: number[] = [];
    for (let index = 0; index < SAVES; index += 1) {
      const body = { ...LUNGE, name: `${LUNGE.name} ${index}` };
      const started = performance.now();
      const response = await create(body);
      durations.push(performance.now() - started);
      expect(response.status).toBe(201);
      expect(response.body).toMatchObject({ ...body, owner_id: athlete.userId, is_public: false });
    }
    expect(Math.max(...durations)).toBeLessThanOrEqual(SAVE_BUDGET_MS);

    expect(
      (await create({ name: "Only a name", measure: "repetition", main_vibe: "strength" })).status,
    ).toBe(201);
    expect((await create({ name: "No measure" })).status).toBe(400);
    const old = {
      name: "Old field",
      measure: "repetition",
      main_vibe: "strength",
      type_code: "yoga",
    };
    expect((await create(old)).status).toBe(400);
  });

  it("finds public exercises page by page, 20 at a time and at most 100 (US-2.2-AC01)", async () => {
    await db("exercises").insert(
      Array.from({ length: PAGE.default + 1 }, (_, index) => ({
        name: `Row ${String(index).padStart(2, "0")}`,
        measure: "repetition",
        main_vibe: "strength",
        owner_id: athlete.userId,
        is_public: true,
      })),
    );
    await create({ ...LUNGE, name: "Row in private" });

    const first = await search({ is_public: "true", q: "row" });
    expect(first).toMatchObject({ total: PAGE.default + 1, limit: PAGE.default });
    expect(first.data).toHaveLength(PAGE.default);
    expect(await names({ is_public: "true", q: "row", offset: String(PAGE.default) })).toEqual([
      "Row 20",
    ]);

    for (const limit of [0, PAGE.max + 1]) {
      const refused = await request(app)
        .get(EXERCISES)
        .query({ limit })
        .set("Authorization", other.bearer);
      expect(refused.status).toBe(400);
    }
  });

  it("filters by type, Vibe, body part and equipment, also combined (US-2.11-AC03)", async () => {
    const shared = { ...LUNGE, is_public: true };
    await create({ ...shared, name: "A Swim", main_vibe: "endurance", second_vibe: "strength" });
    await create({ ...shared, name: "B Press", main_body_part: "chest" });
    await create({
      ...shared,
      name: "C Row",
      measure: "distance_duration",
      auxiliary_body_part: "chest",
      equipment: ["machine", "bench"],
    });

    expect(await names({ measure: "distance_duration" })).toEqual(["C Row"]);
    // The main value first, then the exercises that have it as their second one.
    expect(await names({ vibe: "strength" })).toEqual(["B Press", "C Row", "A Swim"]);
    expect(await names({ body_part: "chest" })).toEqual(["B Press", "C Row"]);
    expect(await names({ equipment: "bench" })).toEqual(["C Row"]);
    expect(await names({ vibe: "strength", body_part: "legs", equipment: "dumbbell" })).toEqual([
      "A Swim",
    ]);
    expect(await names({ vibe: "endurance", body_part: "chest" })).toEqual([]);
  });

  it("answers a search without a hit with an empty list and 200", async () => {
    expect(await search({ q: "nothing like this" })).toMatchObject({ data: [], total: 0 });
  });
});
