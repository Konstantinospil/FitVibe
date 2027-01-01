import type { Knex } from "knex";
import { db } from "../../../../apps/backend/src/db/connection.js";
import * as repository from "../../../../apps/backend/src/modules/programs/programs.repository.js";
import * as service from "../../../../apps/backend/src/modules/programs/programs.service.js";
import * as auditUtil from "../../../../apps/backend/src/modules/common/audit.util.js";
import * as agePolicy from "../../../../apps/backend/src/modules/users/users.age-policy.js";
import * as workoutsService from "../../../../apps/backend/src/modules/workouts/workouts.service.js";
import type { ProgramCardRow } from "../../../../apps/backend/src/modules/programs/programs.repository.js";
import type { WorkoutCopyRow } from "../../../../apps/backend/src/modules/workouts/workouts.types.js";
import { programVariant } from "../../test-helpers/programs.js";

jest.mock("../../../../apps/backend/src/db/connection.js", () => ({
  db: { transaction: jest.fn() },
}));
jest.mock("../../../../apps/backend/src/modules/programs/programs.repository.js");
jest.mock("../../../../apps/backend/src/modules/common/audit.util.js");
jest.mock("../../../../apps/backend/src/modules/users/users.age-policy.js");
jest.mock("../../../../apps/backend/src/modules/workouts/workouts.service.js");

const repo = jest.mocked(repository);
const audit = jest.mocked(auditUtil);
const workouts = jest.mocked(workoutsService);

const OWNER = "owner-1";
const VIEWER = "viewer-1";
const PROGRAM = "program-1";
const WORKOUT = "workout-1";
const NOW = "2026-12-30T10:00:00.000Z";

const cardRow: ProgramCardRow = {
  id: PROGRAM,
  owner_id: OWNER,
  name: "Marathon",
  description: null,
  type: "duration",
  visibility: "public",
  created_at: NOW,
  updated_at: NOW,
  archived_at: null,
  owner_username: "sam",
  owner_display_name: "Sam",
};
const workoutRow = {
  id: WORKOUT,
  owner_id: OWNER,
  source_session_id: "session-1",
  name: "Easy run",
  visibility: "private" as const,
  created_at: NOW,
  updated_at: NOW,
  archived_at: null,
  planned_duration_min: 45,
  creator_name: null,
};
const notFound = { status: 404, code: "E.PROGRAM.NOT_FOUND" };

describe("programs service (ADR-081)", () => {
  beforeEach(() => {
    jest
      .mocked(db.transaction as (run: (trx: Knex.Transaction) => unknown) => unknown)
      .mockImplementation((run) => run({} as Knex.Transaction));
    repo.findVisibleProgramCard.mockResolvedValue(cardRow);
    repo.findVariantSummaries.mockResolvedValue([
      {
        id: "variant-1",
        program_id: PROGRAM,
        name: "2 weeks",
        order_index: 1,
        sessions_per_week: 1,
        week_count: "2",
      },
    ]);
    repo.findPhases.mockResolvedValue([
      { id: "p-1", variant_id: "variant-1", kind: "build_up", order_index: 1, weeks: 1 },
      { id: "p-2", variant_id: "variant-1", kind: "tapering", order_index: 2, weeks: 1 },
    ]);
    repo.findSessions.mockResolvedValue(
      [1, 2].map((week) => ({
        id: `s-${week}`,
        variant_id: "variant-1",
        week_number: week,
        order_index: 1,
        template_id: WORKOUT,
        load_factor: "0.80",
      })),
    );
    repo.findProgramWorkouts.mockResolvedValue([workoutRow]);
    repo.lockOwnWorkouts.mockResolvedValue(new Set([WORKOUT]));
    repo.findOwnWorkoutIds.mockResolvedValue(new Set([WORKOUT]));
    workouts.copyVisibleWorkouts.mockResolvedValue(new Map());
    repo.updateProgram.mockResolvedValue(1);
  });

  it("shows a program week by week", async () => {
    expect(await service.getProgram(VIEWER, PROGRAM)).toMatchObject({
      isOwner: false,
      owner: { id: OWNER, username: "sam", displayName: "Sam" },
      variants: [
        {
          weekCount: 2,
          phases: [
            { kind: "build_up", weeks: 1 },
            { kind: "tapering", weeks: 1 },
          ],
          weeks: [
            { week: 1, sessions: [{ workoutId: WORKOUT, loadFactor: 0.8 }] },
            { week: 2, sessions: [{ workoutId: WORKOUT, loadFactor: 0.8 }] },
          ],
        },
      ],
      workouts: [{ id: WORKOUT, name: "Easy run", plannedDurationMin: 45 }],
    });
  });

  it("creates a private program and records it", async () => {
    const created = await service.createProgram(OWNER, {
      name: "Marathon",
      type: "duration",
      variants: [programVariant(WORKOUT)],
    });
    expect(created.id).toBe(PROGRAM);
    expect(repo.insertProgram.mock.calls[0][0]).toMatchObject({
      owner_id: OWNER,
      description: null,
      visibility: "private",
    });
    expect(repo.lockOwnWorkouts.mock.calls[0][1]).toEqual([WORKOUT]);
    expect(audit.insertAudit).toHaveBeenCalledWith(
      expect.objectContaining({ action: "program.create", actorUserId: OWNER }),
    );
  });

  it("points to a copy of somebody else's workout (ADR-086)", async () => {
    const copy = {
      id: "copy-1",
      owner_id: OWNER,
      source_session_id: null,
      copied_from_id: "public-1",
    } as WorkoutCopyRow;
    workouts.copyVisibleWorkouts.mockResolvedValue(new Map([["public-1", copy]]));
    repo.lockOwnWorkouts.mockResolvedValue(new Set(["copy-1"]));
    await service.editProgram(OWNER, PROGRAM, { variants: [programVariant("public-1")] });
    expect(repo.insertWorkoutCopies.mock.calls[0][0]).toEqual([copy]);
    const [, [variant]] = repo.replaceVariants.mock.calls[0];
    expect(variant.weeks[0].sessions[0].workout_id).toBe("copy-1");
    expect(repo.deleteUnusedWorkoutCopies).toHaveBeenCalled();
  });

  it.each([
    ["the athlete can't see", () => repo.findOwnWorkoutIds.mockResolvedValue(new Set())],
    ["archived meanwhile", () => repo.lockOwnWorkouts.mockResolvedValue(new Set())],
  ])("refuses workouts %s", async (_case, arrange) => {
    arrange();
    await expect(
      service.editProgram(OWNER, PROGRAM, { variants: [programVariant(WORKOUT)] }),
    ).rejects.toMatchObject({
      status: 422,
      code: "E.PROGRAM.WORKOUT_NOT_FOUND",
      details: { workoutIds: [WORKOUT] },
    });
    expect(repo.replaceVariants).not.toHaveBeenCalled();
    expect(audit.insertAudit).not.toHaveBeenCalled();
  });

  it("checks the age rule before sharing, and leaves variants alone when none are given", async () => {
    await service.editProgram(OWNER, PROGRAM, { visibility: "public" });
    expect(agePolicy.assertVisibilityAllowed).toHaveBeenCalledWith(OWNER, "public");
    expect(repo.replaceVariants).not.toHaveBeenCalled();
  });

  it("lists cards with their variants", async () => {
    repo.listProgramCards.mockResolvedValue({ rows: [cardRow], total: 1 });
    const list = await service.listPrograms(OWNER, "mine", 20, 0);
    expect(list).toMatchObject({
      total: 1,
      data: [{ isOwner: true, variants: [{ weekCount: 2 }] }],
    });
  });

  it("shows only workouts of the program", async () => {
    jest
      .mocked(workoutsService.readPlannedStructure)
      .mockResolvedValue({ exercises: [], blocks: [] });
    expect(await service.getProgramWorkout(VIEWER, PROGRAM, WORKOUT)).toEqual({
      id: WORKOUT,
      name: "Easy run",
      plannedDurationMin: 45,
      exercises: [],
      blocks: [],
    });
    await expect(service.getProgramWorkout(VIEWER, PROGRAM, "other")).rejects.toMatchObject({
      code: "E.WORKOUT.NOT_FOUND",
    });
  });

  it("answers 404 for programs the athlete can't see, change or archive", async () => {
    repo.findVisibleProgramCard.mockResolvedValue(undefined);
    repo.updateProgram.mockResolvedValue(0);
    repo.archiveProgram.mockResolvedValue(0);
    await expect(service.getProgram(VIEWER, PROGRAM)).rejects.toMatchObject(notFound);
    await expect(service.editProgram(VIEWER, PROGRAM, { name: "Mine" })).rejects.toMatchObject(
      notFound,
    );
    await expect(service.removeProgram(VIEWER, PROGRAM)).rejects.toMatchObject(notFound);
  });

  it("archives a program and records it", async () => {
    repo.archiveProgram.mockResolvedValue(1);
    await service.removeProgram(OWNER, PROGRAM);
    expect(audit.insertAudit).toHaveBeenCalledWith(
      expect.objectContaining({ action: "program.archive", entityId: PROGRAM }),
    );
  });
});
