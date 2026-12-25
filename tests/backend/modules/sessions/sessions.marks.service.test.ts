import { describe, expect, it, jest } from "@jest/globals";
import * as repo from "../../../../apps/backend/src/modules/sessions/sessions.marks.repository.js";
import { listSessionMarks } from "../../../../apps/backend/src/modules/sessions/sessions.marks.service.js";

jest.mock("../../../../apps/backend/src/modules/sessions/sessions.marks.repository.js");

const mockRepo = jest.mocked(repo);
const planned_at = new Date("2026-12-24T08:00:00.000Z");
const row = (id: string, type_code: string | null, muscle_group: string | null, sets: string) => ({
  id,
  planned_at,
  type_code,
  muscle_group,
  sets,
});
const marksOf = async (...rows: repo.CompletedSetsRow[]) => {
  mockRepo.listCompletedSets.mockResolvedValue(rows);
  return listSessionMarks("user-1", "2026-12-01T00:00:00Z", "2026-12-31T23:59:59Z");
};

describe("session marks service (US-25.4-AC01)", () => {
  it.each(["endurance", "cardio", "hiit"])("counts %s as cardio", async (type) => {
    await expect(marksOf(row("a", type, "legs", "1"))).resolves.toMatchObject([{ cardio: true }]);
  });

  it.each(["strength", null])("does not count %s as cardio", async (type) => {
    await expect(marksOf(row("a", type, "legs", "1"))).resolves.toMatchObject([{ cardio: false }]);
  });

  it("adds up sets per body area and puts unknown muscle groups under other", async () => {
    const marks = await marksOf(
      row("a", "strength", "full_body", "2"),
      row("a", "hiit", " Full_Body ", "3"),
      row("a", "strength", "neck", "1"),
      row("a", "strength", null, "1"),
    );
    expect(marks).toEqual([
      {
        sessionId: "a",
        plannedAt: planned_at.toISOString(),
        cardio: true,
        bodyAreas: { full_body: 5, other: 2 },
      },
    ]);
  });

  it("keeps the workouts apart and in order, and asks for the range once", async () => {
    mockRepo.listCompletedSets.mockClear();
    const marks = await marksOf(row("a", null, "legs", "1"), row("b", null, "core", "2"));
    expect(marks.map((mark) => mark.sessionId)).toEqual(["a", "b"]);
    expect(mockRepo.listCompletedSets.mock.calls).toEqual([
      ["user-1", "2026-12-01T00:00:00Z", "2026-12-31T23:59:59Z"],
    ]);
  });

  it("has no marks for a range without workouts", async () => {
    await expect(marksOf()).resolves.toEqual([]);
  });
});
