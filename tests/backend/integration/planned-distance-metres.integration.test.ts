import { it, expect } from "@jest/globals";
import { randomUUID } from "node:crypto";
import db from "../../../apps/backend/src/db/index.js";
import {
  down,
  up,
} from "../../../apps/backend/src/db/migrations/202612300002_store_planned_exercise_distance_in_metres.js";
import { describeWithTestDatabase } from "../../setup/db-availability.js";

/**
 * ADR-083 conversion (202612300002). Runs inside one transaction that is always rolled
 * back, so the shared test database is unchanged afterwards.
 */
describeWithTestDatabase("Integration: planned distance in metres (202612300002)", () => {
  it("turns stored kilometres into metres and back, and leaves blanks blank", async () => {
    const trx = await db.transaction();
    try {
      await down(trx);
      await trx("roles")
        .insert({ code: "athlete", description: "athlete" })
        .onConflict("code")
        .ignore();
      const userId = randomUUID();
      await trx("users").insert({
        id: userId,
        display_name: "Metres",
        role_code: "athlete",
        password_hash: "not-a-login",
      });
      const sessionId = randomUUID();
      await trx("sessions").insert({
        id: sessionId,
        owner_id: userId,
        planned_at: new Date().toISOString(),
      });
      const kilometres = [5, 42.2, null];
      const rows = kilometres.map((distance, index) => ({
        id: randomUUID(),
        distance,
        order_index: index + 1,
      }));
      await trx("session_exercises").insert(
        rows.map(({ id, order_index }) => ({ id, session_id: sessionId, order_index })),
      );
      await trx("planned_exercise_attributes").insert(
        rows.map(({ id, distance }) => ({ session_exercise_id: id, distance })),
      );
      const stored = async (column: string) => {
        const found = await trx("planned_exercise_attributes as target")
          .join("session_exercises as exercise", "exercise.id", "target.session_exercise_id")
          .where("exercise.session_id", sessionId)
          .orderBy("exercise.order_index")
          .pluck<Array<string | null>>(`target.${column}`);
        return found.map((value) => (value === null ? null : Number(value)));
      };

      await up(trx);
      expect(await stored("distance_m")).toEqual([5000, 42200, null]);

      await down(trx);
      expect(await stored("distance")).toEqual(kilometres);
    } finally {
      await trx.rollback();
    }
  });
});
