import { describe, expect, it, jest } from "@jest/globals";
import { db } from "../../../../apps/backend/src/db/connection.js";
import { listSessionMarksHandler } from "../../../../apps/backend/src/modules/sessions/sessions.controller.js";
import { athleteRequest, responseDouble } from "../../test-helpers/http-doubles.js";

jest.mock("../../../../apps/backend/src/db/connection.js", () => ({
  db: Object.assign(jest.fn(), { raw: jest.fn(), transaction: jest.fn() }),
}));

const planned_at = new Date("2026-12-24T08:00:00.000Z");
const query = { from: "2026-12-01T00:00:00Z", to: "2026-12-31T23:59:59Z" };

describe("session marks (US-25.4-AC01)", () => {
  it("sums a workout's sets per body area, by main Vibe and body part only", async () => {
    const row = (
      id: string,
      main_vibe: string | null,
      main_body_part: string | null,
      sets: string,
    ) => ({ id, planned_at, main_vibe, main_body_part, sets });
    const raw = jest.mocked(db.raw).mockResolvedValue({
      rows: [
        row("a", "strength", "chest", "3"),
        row("a", "endurance", "chest", "2"),
        row("a", "strength", null, "1"),
        row("a", null, null, "1"),
        row("b", "strength", "legs", "4"),
      ],
    } as never);
    const res = responseDouble();
    await listSessionMarksHandler(athleteRequest("user-1", { query }), res);
    const plannedAt = planned_at.toISOString();
    expect(res.json).toHaveBeenCalledWith({
      marks: [
        { sessionId: "a", plannedAt, cardio: true, bodyAreas: { chest: 5, other: 2 } },
        { sessionId: "b", plannedAt, cardio: false, bodyAreas: { legs: 4 } },
      ],
    });
    // One request, however many days.
    expect(raw).toHaveBeenCalledTimes(1);
  });

  it("refuses a range without an end", async () => {
    await expect(
      listSessionMarksHandler(
        athleteRequest("user-1", { query: { from: query.from } }),
        responseDouble(),
      ),
    ).rejects.toMatchObject({ status: 400, code: "INVALID_RANGE" });
  });
});
