import { GLOBAL_EXERCISE_COUNT } from "../../../../apps/backend/src/db/fixtures/globalExerciseCount.js";
import type { Knex } from "knex";
import { jest } from "@jest/globals";
import { seed as seedRoles } from "../../../../apps/backend/src/db/seeds/001_roles.js";
import { seed as seedGenders } from "../../../../apps/backend/src/db/seeds/002_genders.js";
import { seed as seedFitnessLevels } from "../../../../apps/backend/src/db/seeds/003_fitness_levels.js";
import { seed as seedUsers } from "../../../../apps/backend/src/db/seeds/005_users.js";
import { seed as seedProfiles } from "../../../../apps/backend/src/db/seeds/Demo Data/006_profiles.js";
import { seed as seedUserContacts } from "../../../../apps/backend/src/db/seeds/Demo Data/007_user_contacts.js";
import { seed as seedGlobalExercises } from "../../../../apps/backend/src/db/seeds/008_global_exercises.js";
import { seed as seedBadgeCatalog } from "../../../../apps/backend/src/db/seeds/009_badge_catalog.js";
import { seed as seedExercises } from "../../../../apps/backend/src/db/seeds/Demo Data/009_exercises.js";
import { seed as seedSessions } from "../../../../apps/backend/src/db/seeds/Demo Data/010_sessions.js";
import { seed as seedSessionExercises } from "../../../../apps/backend/src/db/seeds/Demo Data/011_session_exercises.js";
import { seed as seedPlannedAttributes } from "../../../../apps/backend/src/db/seeds/Demo Data/012_planned_exercise_attributes.js";
import { seed as seedUserPoints } from "../../../../apps/backend/src/db/seeds/Demo Data/014_user_points.js";
import { seed as seedBadges } from "../../../../apps/backend/src/db/seeds/Demo Data/015_badges.js";
import { seed as seedFollowers } from "../../../../apps/backend/src/db/seeds/Demo Data/016_followers.js";
import { seed as seedMedia } from "../../../../apps/backend/src/db/seeds/Demo Data/017_media.js";
import { seed as seedExerciseSets } from "../../../../apps/backend/src/db/seeds/Demo Data/019_exercise_sets.js";
import { seed as seedPlans } from "../../../../apps/backend/src/db/seeds/Demo Data/020_plans.js";
import { hashPassword } from "../../../../apps/backend/src/modules/auth/password-hashing.service.js";

jest.mock("../../../../apps/backend/src/modules/auth/password-hashing.service.js", () => ({
  hashPassword: jest.fn((value: string) => Promise.resolve(`hashed-${value}`)),
}));

type InsertChain = {
  insert: jest.Mock;
  onConflict: jest.Mock;
  ignore: jest.Mock;
  merge: jest.Mock;
  where: jest.Mock;
  orderBy: jest.Mock;
  first: jest.Mock;
};

const ADMIN_ID = "11111111-1111-4111-8111-111111111111";

function createInsertChain(): InsertChain {
  const chain: InsertChain = {
    insert: jest.fn(),
    onConflict: jest.fn(),
    ignore: jest.fn(),
    merge: jest.fn(),
    where: jest.fn(),
    orderBy: jest.fn(),
    first: jest.fn(),
  };
  chain.insert.mockReturnValue(chain);
  chain.onConflict.mockReturnValue(chain);
  chain.where.mockReturnValue(chain);
  chain.orderBy.mockReturnValue(chain);
  chain.first.mockResolvedValue({ version: "2024-06-01" });
  chain.ignore.mockResolvedValue(undefined);
  chain.merge.mockResolvedValue(undefined);
  return chain;
}

function createKnexMock() {
  const chains = new Map<string, InsertChain>();
  const knexSpy = jest.fn((table: string) => {
    if (!chains.has(table)) {
      const chain = createInsertChain();
      if (table === "users") {
        chain.first.mockResolvedValue(undefined);
      }
      chains.set(table, chain);
    }
    return chains.get(table)!;
  });
  const rawMock = jest.fn().mockResolvedValue(undefined);
  const schemaMock = {
    hasTable: jest.fn().mockResolvedValue(false),
  };
  const knex = Object.assign(knexSpy, {
    raw: rawMock,
    schema: schemaMock,
  }) as unknown as Knex;

  return {
    knex,
    knexSpy,
    rawMock,
    schemaMock,
    getChain: (table: string): InsertChain => {
      const chain = chains.get(table);
      if (!chain) {
        throw new Error(`No insert chain recorded for table ${table}`);
      }
      return chain;
    },
  };
}

interface SeedTestCase {
  name: string;
  seedFn: (knex: Knex) => Promise<void>;
  table: string;
  conflict: string | string[];
  strategy: "ignore" | "merge";
  sampleMatcher?: Record<string, unknown>;
  rawCalls?: string[];
  assertInsert?: (rows: unknown[]) => void;
}

describe("database seed modules", () => {
  const seedCases: SeedTestCase[] = [
    {
      name: "roles",
      seedFn: seedRoles,
      table: "roles",
      conflict: "code",
      strategy: "merge",
      sampleMatcher: { code: "admin" },
    },
    {
      name: "genders",
      seedFn: seedGenders,
      table: "genders",
      conflict: "code",
      strategy: "ignore",
      sampleMatcher: { code: "woman" },
    },
    {
      name: "fitness levels",
      seedFn: seedFitnessLevels,
      table: "fitness_levels",
      conflict: "code",
      strategy: "merge",
      sampleMatcher: { code: "intermediate" },
    },
    {
      name: "users",
      seedFn: seedUsers,
      table: "users",
      conflict: "id",
      strategy: "ignore",
      sampleMatcher: { id: ADMIN_ID },
      assertInsert: (rows) => {
        const hashMock = jest.mocked(hashPassword);
        expect(hashMock).toHaveBeenCalledTimes(1);
        expect(hashMock).toHaveBeenCalledWith(process.env.ADMIN_PASSWORD);
        expect(rows).toHaveLength(1);
        const row = (rows as Array<{ id?: string; password_hash?: string }>).find(
          (entry) => entry.id === ADMIN_ID,
        ) as {
          password_hash: string;
        };
        expect(row.password_hash).toBe(`hashed-${process.env.ADMIN_PASSWORD}`);
      },
    },
    {
      name: "profiles",
      seedFn: seedProfiles,
      table: "profiles",
      conflict: "user_id",
      strategy: "merge",
      sampleMatcher: { gender_code: "woman" },
    },
    {
      name: "user_contacts",
      seedFn: seedUserContacts,
      table: "user_contacts",
      conflict: "id",
      strategy: "ignore",
      sampleMatcher: { type: "email" },
    },
    {
      name: "global exercises",
      seedFn: seedGlobalExercises,
      table: "exercises",
      conflict: "id",
      strategy: "ignore",
      assertInsert: (rows) => {
        expect(rows).toHaveLength(GLOBAL_EXERCISE_COUNT);
        const names = (rows as Array<{ name: string }>).map(({ name }) => name.toLowerCase());
        expect(new Set(names).size).toBe(names.length);
        expect(names).toEqual(
          expect.arrayContaining(["horseback ride", "elliptical", "cloud hands"]),
        );
        // Whole practices are workouts; the list holds their movements (ADR-085).
        for (const practice of ["yoga nidra", "tai chi", "qigong"]) {
          expect(names).not.toContain(practice);
        }
      },
    },
    {
      name: "badge catalog",
      seedFn: seedBadgeCatalog,
      table: "badge_catalog",
      conflict: "code",
      strategy: "merge",
      sampleMatcher: { code: "first_session" },
      assertInsert: (rows) => {
        expect((rows as unknown[]).length).toBeGreaterThanOrEqual(36);
        const roleOnly = (rows as Array<{ code: string; criteria: Record<string, unknown> }>).find(
          (entry) => entry.code === "onboard_pro",
        );
        expect(roleOnly?.criteria).toEqual({ requires: "coaching" });
      },
    },
    {
      name: "exercises",
      seedFn: seedExercises,
      table: "exercises",
      conflict: "id",
      strategy: "ignore",
      assertInsert: (rows) => {
        expect(rows).toEqual(
          expect.arrayContaining([
            expect.objectContaining({ name: "Back Squat", equipment: ["barbell"] }),
          ]),
        );
      },
    },
    {
      name: "sessions",
      seedFn: seedSessions,
      table: "sessions",
      conflict: "id",
      strategy: "ignore",
    },
    {
      name: "session_exercises",
      seedFn: seedSessionExercises,
      table: "session_exercises",
      conflict: "id",
      strategy: "ignore",
      sampleMatcher: { order_index: 1 },
    },
    {
      name: "planned attribute rows",
      seedFn: seedPlannedAttributes,
      table: "planned_exercise_attributes",
      conflict: "session_exercise_id",
      strategy: "merge",
      sampleMatcher: { rest: "00:03:00" },
    },
    {
      name: "user_points",
      seedFn: seedUserPoints,
      table: "user_points",
      conflict: "id",
      strategy: "ignore",
      sampleMatcher: { source_type: "session_completed" },
    },
    {
      name: "followers",
      seedFn: seedFollowers,
      table: "followers",
      conflict: ["follower_id", "following_id"],
      strategy: "ignore",
      sampleMatcher: { follower_id: ADMIN_ID },
    },
    {
      name: "media",
      seedFn: seedMedia,
      table: "media",
      conflict: "id",
      strategy: "ignore",
      sampleMatcher: { media_type: "photo" },
    },
    {
      name: "exercise sets",
      seedFn: seedExerciseSets,
      table: "exercise_sets",
      conflict: "id",
      strategy: "ignore",
      sampleMatcher: { order_index: 1 },
    },
    {
      name: "plans",
      seedFn: seedPlans,
      table: "plans",
      conflict: "id",
      strategy: "ignore",
      sampleMatcher: { name: "Autumn Marathon Build" },
    },
  ];

  it.each(seedCases)(
    "inserts data for %s",
    async ({ seedFn, table, conflict, strategy, sampleMatcher, rawCalls, assertInsert }) => {
      const { knex, knexSpy, rawMock, schemaMock, getChain } = createKnexMock();

      // For the profiles seed, mock hasTable to return true for "profiles"
      if (table === "profiles") {
        schemaMock.hasTable.mockResolvedValue(true);
      }

      await seedFn(knex);

      expect(knexSpy).toHaveBeenCalledWith(table);
      const chain = getChain(table);
      expect(chain.insert).toHaveBeenCalled();
      expect(chain.onConflict).toHaveBeenCalledWith(conflict);
      if (strategy === "ignore") {
        expect(chain.ignore).toHaveBeenCalled();
        expect(chain.merge).not.toHaveBeenCalled();
      } else {
        expect(chain.merge).toHaveBeenCalled();
        expect(chain.ignore).not.toHaveBeenCalled();
      }

      const insertedRows = chain.insert.mock.calls[0][0] as unknown[];
      expect(Array.isArray(insertedRows)).toBe(true);
      if (sampleMatcher) {
        expect(insertedRows).toEqual(
          expect.arrayContaining([expect.objectContaining(sampleMatcher)]),
        );
      }
      assertInsert?.(insertedRows);

      rawCalls?.forEach((sql) => {
        expect(rawMock).toHaveBeenCalledWith(sql);
      });
    },
  );

  // Test ownership: #557 — administrator bootstrap password policy boundary.
  it("rejects bootstrap administrator passwords shorter than 16 characters before any DB writes", async () => {
    const original = process.env.ADMIN_PASSWORD;
    try {
      for (const password of ["", "a".repeat(15)]) {
        jest.mocked(hashPassword).mockClear();
        process.env.ADMIN_PASSWORD = password;
        const { knex, knexSpy, getChain } = createKnexMock();
        await expect(seedUsers(knex)).rejects.toThrow(
          "ADMIN_PASSWORD must be configured with at least 16 characters",
        );
        expect(knexSpy).toHaveBeenCalledWith("users");
        expect(getChain("users").insert).not.toHaveBeenCalled();
        expect(jest.mocked(hashPassword)).not.toHaveBeenCalled();
      }
    } finally {
      if (original === undefined) {
        delete process.env.ADMIN_PASSWORD;
      } else {
        process.env.ADMIN_PASSWORD = original;
      }
    }
  });

  it("refuses the published example password before any DB writes (#788)", async () => {
    const original = process.env.ADMIN_PASSWORD;
    try {
      process.env.ADMIN_PASSWORD = "change_me_in_production";
      const { knex, getChain } = createKnexMock();
      await expect(seedUsers(knex)).rejects.toThrow("common or published example password");
      expect(getChain("users").insert).not.toHaveBeenCalled();
    } finally {
      if (original === undefined) {
        delete process.env.ADMIN_PASSWORD;
      } else {
        process.env.ADMIN_PASSWORD = original;
      }
    }
  });

  // Test ownership: #557 — production deployments must not need bootstrap
  // secrets again or overwrite credential attestations of existing admins.
  it("does not require ADMIN_PASSWORD or mutate an existing administrator during reseeding", async () => {
    const original = process.env.ADMIN_PASSWORD;
    try {
      delete process.env.ADMIN_PASSWORD;
      const { knex, getChain } = createKnexMock();
      // Initialize the user query chain before overriding its lookup result.
      knex("users");
      const users = getChain("users");
      users.first.mockResolvedValue({ id: ADMIN_ID });
      const hashMock = jest.mocked(hashPassword);
      hashMock.mockClear();

      await expect(seedUsers(knex)).resolves.toBeUndefined();

      expect(users.where).toHaveBeenCalledWith({ id: ADMIN_ID });
      expect(users.insert).not.toHaveBeenCalled();
      expect(hashMock).not.toHaveBeenCalled();
      expect(getChain("user_contacts").insert).toHaveBeenCalled();
      expect(getChain("profiles").insert).toHaveBeenCalled();
    } finally {
      if (original === undefined) {
        delete process.env.ADMIN_PASSWORD;
      } else {
        process.env.ADMIN_PASSWORD = original;
      }
    }
  });

  // Test ownership: #557 — bootstrap administrator exact minimum acceptance.
  it("accepts an exactly 16-character bootstrap admin password and persists only its hash", async () => {
    const original = process.env.ADMIN_PASSWORD;
    const minimumPassword = "a".repeat(16);
    try {
      process.env.ADMIN_PASSWORD = minimumPassword;
      const { knex, getChain } = createKnexMock();
      const hashMock = jest.mocked(hashPassword);

      await expect(seedUsers(knex)).resolves.toBeUndefined();

      expect(hashMock).toHaveBeenCalledWith(minimumPassword);
      const userRows = getChain("users").insert.mock.calls[0][0] as Array<{
        id: string;
        role_code: string;
        password_hash: string;
      }>;
      expect(userRows).toEqual([
        expect.objectContaining({
          id: ADMIN_ID,
          role_code: "admin",
          password_hash: `hashed-${minimumPassword}`,
        }),
      ]);
      expect(userRows[0].password_hash).not.toBe(minimumPassword);
    } finally {
      if (original === undefined) {
        delete process.env.ADMIN_PASSWORD;
      } else {
        process.env.ADMIN_PASSWORD = original;
      }
    }
  });

  it("seeds only the bootstrap admin identity from 005_users", async () => {
    const { knex, getChain } = createKnexMock();

    await seedUsers(knex);

    const contacts = getChain("user_contacts");
    expect(contacts.onConflict).toHaveBeenCalledWith("id");
    expect(contacts.ignore).toHaveBeenCalled();
    expect(contacts.insert.mock.calls[0][0]).toEqual([
      expect.objectContaining({ value: "admin@fitvibe.local" }),
    ]);

    const profiles = getChain("profiles");
    expect(profiles.onConflict).toHaveBeenCalledWith("user_id");
    expect(profiles.ignore).toHaveBeenCalled();
    expect(profiles.insert.mock.calls[0][0]).toEqual([
      expect.objectContaining({ alias: "admin", visibility: "private" }),
    ]);

    const vibes = getChain("user_domain_vibe_levels");
    expect(vibes.onConflict).toHaveBeenCalledWith(["user_id", "domain_code"]);
    expect(vibes.ignore).toHaveBeenCalled();
    expect(vibes.insert.mock.calls[0][0]).toHaveLength(6);
  });

  it("seeds Jane's first_session award without overwriting the catalog", async () => {
    const { knex, knexSpy, getChain } = createKnexMock();

    await seedBadges(knex);

    expect(knexSpy).not.toHaveBeenCalledWith("badge_catalog");

    const badgesChain = getChain("badges");
    expect(badgesChain.insert).toHaveBeenCalled();
    expect(badgesChain.onConflict).toHaveBeenCalledWith("id");
    expect(badgesChain.ignore).toHaveBeenCalled();
    const insertedBadges = badgesChain.insert.mock.calls[0][0];
    expect(insertedBadges[0]).toHaveProperty("metadata");
    expect(insertedBadges[0].badge_type).toBe("first_session");
  });
});
