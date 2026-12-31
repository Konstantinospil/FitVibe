import { it, expect } from "@jest/globals";
import { randomUUID } from "node:crypto";
import db from "../../../apps/backend/src/db/index.js";
import {
  down,
  up,
} from "../../../apps/backend/src/db/migrations/202612300001_add_exercise_distance_profile.js";
import catalogue from "../../../apps/backend/src/db/fixtures/global-exercises.json";
import { describeWithTestDatabase } from "../../setup/db-availability.js";

/**
 * ADR-083 backfill (202612300001). Down and up run inside one transaction that is always
 * rolled back, so the shared test database is unchanged afterwards.
 */
describeWithTestDatabase("Integration: distance profile backfill (202612300001)", () => {
  it("gives existing exercises the catalogue's units, and nothing to other tags", async () => {
    const trx = await db.transaction();
    try {
      await down(trx);
      const row = (name: string, tags: string[]) => ({
        id: randomUUID(),
        name,
        tags: JSON.stringify(tags),
        is_public: false,
      });
      const catalogued = catalogue.map((exercise) => ({
        ...row(`Backfill ${exercise.name}`, exercise.tags),
        profile: exercise.distance_profile,
      }));
      // "throw" contains "row" and "trunk" contains "run"; only whole tags count.
      const throwing = row("Backfill throw", ["throw", "trunk"]);
      await trx("exercises").insert([
        ...catalogued.map(({ profile: _profile, ...exercise }) => exercise),
        throwing,
      ]);

      await up(trx);

      const rows = (await trx("exercises")
        .whereIn("id", [...catalogued.map(({ id }) => id), throwing.id])
        .select("id", "distance_profile")) as Array<{
        id: string;
        distance_profile: string | null;
      }>;
      const profiles = new Map(rows.map((entry) => [entry.id, entry.distance_profile]));
      expect(catalogued.filter(({ id, profile }) => profiles.get(id) !== profile)).toEqual([]);
      expect(profiles.get(throwing.id)).toBeNull();
    } finally {
      await trx.rollback();
    }
  });
});
