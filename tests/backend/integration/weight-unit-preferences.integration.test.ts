import { it, expect } from "@jest/globals";
import { randomUUID } from "node:crypto";
import db from "../../../apps/backend/src/db/index.js";
import * as preferences from "../../../apps/backend/src/modules/users/users.preferences.repository.js";
import { describeWithTestDatabase } from "../../setup/db-availability.js";

describeWithTestDatabase("Integration: weight unit preferences (ADR-084)", () => {
  it("follow the measurement system until the athlete chooses them", async () => {
    await db("roles")
      .insert({ code: "athlete", description: "athlete" })
      .onConflict("code")
      .ignore();
    const id = randomUUID();
    await db("users").insert({
      id,
      display_name: "Units",
      role_code: "athlete",
      password_hash: "not-a-login",
    });
    try {
      expect(await preferences.getUserPreferences(id)).toMatchObject({
        measurementSystem: "metric",
        bodyWeightUnit: "kg",
        loadUnit: "kg",
      });
      await preferences.updateUserPreferences(id, { measurementSystem: "imperial" });
      expect(await preferences.getUserPreferences(id)).toMatchObject({
        bodyWeightUnit: "lb",
        loadUnit: "lb",
      });
      // An athlete in Britain: miles and stones, but kilogram plates.
      await preferences.updateUserPreferences(id, { bodyWeightUnit: "st", loadUnit: "kg" });
      expect(await preferences.getUserPreferences(id)).toMatchObject({
        measurementSystem: "imperial",
        bodyWeightUnit: "st",
        loadUnit: "kg",
      });
      // Plates aren't marked in stones; the database refuses it too.
      await expect(db("users").where({ id }).update({ load_unit: "st" })).rejects.toThrow(
        /users_load_unit_check/,
      );
    } finally {
      await db("users").where({ id }).delete();
    }
  });
});
