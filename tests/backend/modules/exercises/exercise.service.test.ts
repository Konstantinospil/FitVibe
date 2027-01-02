import { db } from "../../../../apps/backend/src/db/connection.js";
import * as exerciseService from "../../../../apps/backend/src/modules/exercises/exercise.service.js";
import * as exerciseRepository from "../../../../apps/backend/src/modules/exercises/exercise.repository.js";
import { HttpError } from "../../../../apps/backend/src/utils/http.js";
import type {
  CreateExerciseDTO,
  UpdateExerciseDTO,
  Exercise,
} from "../../../../apps/backend/src/modules/exercises/exercise.types.js";

// Mock dependencies
jest.mock("../../../../apps/backend/src/modules/exercises/exercise.repository.js");
// Track builders by table name for configuration
const queryBuilders: Record<
  string,
  { first: jest.Mock; whereRaw: jest.Mock; andWhere: jest.Mock }
> = {};

jest.mock("../../../../apps/backend/src/db/connection.js", () => {
  const createQueryBuilder = (table: string, defaultValue: unknown = null) => {
    // Get or create builder for this table
    let builderData = queryBuilders[table];
    if (!builderData) {
      const mockFirst = jest.fn().mockResolvedValue(defaultValue);
      const mockWhereRaw = jest.fn(function (this: unknown) {
        return this;
      });
      const mockAndWhere = jest.fn(function (this: unknown) {
        return this;
      });
      builderData = { first: mockFirst, whereRaw: mockWhereRaw, andWhere: mockAndWhere };
      queryBuilders[table] = builderData;
    }

    const builder = Object.assign(Promise.resolve(defaultValue), {
      where: jest.fn(function (this: unknown) {
        return this;
      }),
      whereRaw: builderData.whereRaw,
      andWhere: builderData.andWhere,
      andWhereNot: jest.fn(function (this: unknown) {
        return this;
      }),
      whereNull: jest.fn(function (this: unknown) {
        return this;
      }),
      first: builderData.first,
      select: jest.fn(function (this: unknown) {
        return this;
      }),
    });
    return Object.assign(
      jest.fn((table: string) => builder),
      builder,
    );
  };

  const mockDbFunction = jest.fn((table: string) => createQueryBuilder(table, null)) as jest.Mock;

  return {
    db: mockDbFunction,
  };
});

const mockExerciseRepo = jest.mocked(exerciseRepository);
const mockDb = jest.mocked(db);

describe("Exercise Service", () => {
  const userId = "user-123";
  const exerciseId = "exercise-123";
  const definition = {
    measure: "repetition",
    main_vibe: "strength",
    second_vibe: null,
    main_body_part: null,
    auxiliary_body_part: null,
    equipment: [],
    distance_profile: null,
    description_en: null,
    description_de: null,
  } satisfies Partial<Exercise>;

  beforeEach(() => {
    jest.clearAllMocks();
    // Clear query builders
    Object.keys(queryBuilders).forEach((key) => delete queryBuilders[key]);
  });

  describe("getAll", () => {
    it("should return paginated exercises", async () => {
      const query = { page: 1, limit: 10 };
      const expectedResult = {
        items: [],
        total: 0,
        page: 1,
        limit: 10,
      };

      mockExerciseRepo.listExercises.mockResolvedValue(expectedResult);

      const result = await exerciseService.getAll(userId, query);

      expect(result).toEqual(expectedResult);
      expect(mockExerciseRepo.listExercises).toHaveBeenCalledWith(userId, query, false);
    });

    it("should pass isAdmin flag to repository", async () => {
      const query = { page: 1, limit: 10 };
      mockExerciseRepo.listExercises.mockResolvedValue({
        items: [],
        total: 0,
        page: 1,
        limit: 10,
      });

      await exerciseService.getAll(userId, query, true);

      expect(mockExerciseRepo.listExercises).toHaveBeenCalledWith(userId, query, true);
    });
  });

  describe("getOne", () => {
    const mockExercise: Exercise = {
      id: exerciseId,
      name: "Test Exercise",
      ...definition,
      owner_id: userId,
      is_public: false,
      archived_at: null,
    };

    it("should return exercise when found", async () => {
      mockExerciseRepo.getExercise.mockResolvedValue(mockExercise);

      const result = await exerciseService.getOne(exerciseId, userId);

      expect(result).toEqual(mockExercise);
      expect(mockExerciseRepo.getExercise).toHaveBeenCalledWith(exerciseId, userId);
    });

    it("should throw 404 when exercise not found", async () => {
      mockExerciseRepo.getExercise.mockResolvedValue(null);

      await expect(exerciseService.getOne(exerciseId, userId)).rejects.toThrow(HttpError);
      await expect(exerciseService.getOne(exerciseId, userId)).rejects.toThrow(
        "EXERCISE_NOT_FOUND",
      );
    });

    it("should throw 404 when exercise belongs to different user", async () => {
      const otherUserExercise: Exercise = {
        ...mockExercise,
        owner_id: "other-user",
      };

      mockExerciseRepo.getExercise.mockResolvedValue(otherUserExercise);

      await expect(exerciseService.getOne(exerciseId, userId)).rejects.toThrow(HttpError);
    });

    it("should return a public exercise owned by a different user", async () => {
      const publicExercise: Exercise = {
        ...mockExercise,
        owner_id: "other-user",
        is_public: true,
      };

      mockExerciseRepo.getExercise.mockResolvedValue(publicExercise);

      const result = await exerciseService.getOne(exerciseId, userId);

      expect(result).toEqual(publicExercise);
    });

    it("should throw 404 when exercise is archived", async () => {
      const archivedExercise: Exercise = {
        ...mockExercise,
        archived_at: new Date().toISOString(),
      };

      mockExerciseRepo.getExercise.mockResolvedValue(archivedExercise);

      await expect(exerciseService.getOne(exerciseId, userId)).rejects.toThrow(HttpError);
    });

    it("should use getExerciseRaw for admin", async () => {
      mockExerciseRepo.getExerciseRaw.mockResolvedValue(mockExercise);

      const result = await exerciseService.getOne(exerciseId, userId, true);

      expect(result).toEqual(mockExercise);
      expect(mockExerciseRepo.getExerciseRaw).toHaveBeenCalledWith(exerciseId);
    });
  });

  describe("createOne", () => {
    const validDto: CreateExerciseDTO = {
      name: "Test Exercise",
      ...definition,
    };

    it("should create exercise successfully", async () => {
      const mockCreated: Exercise = {
        id: exerciseId,
        name: "Test Exercise",
        ...definition,
        owner_id: userId,
        is_public: false,
        archived_at: null,
      };

      // Configure mocks: name is unique
      // Ensure builders exist by calling db() first
      mockDb("exercises");
      if (queryBuilders["exercises"]) {
        queryBuilders["exercises"].first.mockResolvedValue(null); // No duplicate
      }

      mockExerciseRepo.createExercise.mockResolvedValue(undefined);
      mockExerciseRepo.getExercise.mockResolvedValue(mockCreated);

      const result = await exerciseService.createOne(userId, validDto);

      expect(result).toEqual(mockCreated);
      expect(mockExerciseRepo.createExercise).toHaveBeenCalled();
    });

    it("should throw error when name is duplicate", async () => {
      // Configure mocks: name is duplicate
      mockDb("exercises");
      if (queryBuilders["exercises"]) {
        queryBuilders["exercises"].first.mockResolvedValue({ id: "existing-exercise" });
      }

      await expect(exerciseService.createOne(userId, validDto)).rejects.toThrow(HttpError);
      await expect(exerciseService.createOne(userId, validDto)).rejects.toThrow(
        "EXERCISE_DUPLICATE",
      );
    });

    it("should throw error when non-admin tries to set owner_id", async () => {
      const dtoWithOwner: CreateExerciseDTO = {
        ...validDto,
        owner_id: "other-user",
      };

      await expect(exerciseService.createOne(userId, dtoWithOwner)).rejects.toThrow(HttpError);
      await expect(exerciseService.createOne(userId, dtoWithOwner)).rejects.toThrow(
        "EXERCISE_FORBIDDEN",
      );
    });

    it("should throw error when non-admin tries to set owner_id to null", async () => {
      const dtoWithNullOwner: CreateExerciseDTO = {
        ...validDto,
        owner_id: null,
      };

      await expect(exerciseService.createOne(userId, dtoWithNullOwner)).rejects.toThrow(HttpError);
    });

    it("keeps each piece of equipment once", async () => {
      mockDb("exercises");
      queryBuilders["exercises"].first.mockResolvedValue(null);
      mockExerciseRepo.getExercise.mockResolvedValue({ id: exerciseId } as Exercise);
      await exerciseService.createOne(userId, {
        ...validDto,
        equipment: ["bench", "barbell", "bench"],
      });
      expect(mockExerciseRepo.createExercise).toHaveBeenCalledWith(
        expect.objectContaining({ equipment: ["bench", "barbell"] }),
      );
    });

    it.each([
      { second_vibe: "strength" },
      { main_body_part: "legs", auxiliary_body_part: "legs" },
    ] as const)("refuses a second value that repeats the main one: %j", async (repeated) => {
      mockDb("exercises");
      queryBuilders["exercises"].first.mockResolvedValue(null);
      await expect(
        exerciseService.createOne(userId, { ...validDto, ...repeated }),
      ).rejects.toMatchObject({ status: 422, code: "EXERCISE_SECOND_EQUALS_MAIN" });
      expect(mockExerciseRepo.createExercise).not.toHaveBeenCalled();
    });

    it("should allow admin to create exercise for other user", async () => {
      const dtoWithOwner: CreateExerciseDTO = {
        ...validDto,
        owner_id: "other-user",
      };

      const mockCreated: Exercise = {
        id: exerciseId,
        name: "Test Exercise",
        ...definition,
        owner_id: "other-user",
        is_public: false,
        archived_at: null,
      };

      // Configure mocks: name is unique
      mockDb("exercises");
      if (queryBuilders["exercises"]) {
        queryBuilders["exercises"].first.mockResolvedValue(null);
      }

      mockExerciseRepo.createExercise.mockResolvedValue(undefined);
      mockExerciseRepo.getExerciseRaw.mockResolvedValue(mockCreated);

      const result = await exerciseService.createOne(userId, dtoWithOwner, true);

      expect(result.owner_id).toBe("other-user");
    });
  });

  describe("updateOne", () => {
    const existingExercise: Exercise = {
      id: exerciseId,
      name: "Existing Exercise",
      ...definition,
      owner_id: userId,
      is_public: false,
      archived_at: null,
    };

    it("should update exercise successfully", async () => {
      const updateDto: UpdateExerciseDTO = {
        name: "Updated Exercise",
      };

      const mockUpdated: Exercise = {
        ...existingExercise,
        name: "Updated Exercise",
      };

      mockExerciseRepo.getExerciseRaw.mockResolvedValue(existingExercise);
      mockExerciseRepo.updateExercise.mockResolvedValue(1);
      mockExerciseRepo.getExercise.mockResolvedValue(mockUpdated);

      // Configure mock: name is unique
      mockDb("exercises");
      if (queryBuilders["exercises"]) {
        queryBuilders["exercises"].first.mockResolvedValue(null);
      }

      const result = await exerciseService.updateOne(exerciseId, userId, updateDto);

      expect(result.name).toBe("Updated Exercise");
      expect(mockExerciseRepo.updateExercise).toHaveBeenCalled();
    });

    it("should throw 404 when exercise not found", async () => {
      mockExerciseRepo.getExerciseRaw.mockResolvedValue(null);

      await expect(
        exerciseService.updateOne(exerciseId, userId, { name: "New Name" }),
      ).rejects.toThrow(HttpError);
    });

    it("should throw 403 when user does not own exercise", async () => {
      const otherUserExercise: Exercise = {
        ...existingExercise,
        owner_id: "other-user",
      };

      mockExerciseRepo.getExerciseRaw.mockResolvedValue(otherUserExercise);

      await expect(
        exerciseService.updateOne(exerciseId, userId, { name: "New Name" }),
      ).rejects.toThrow(HttpError);
      await expect(
        exerciseService.updateOne(exerciseId, userId, { name: "New Name" }),
      ).rejects.toThrow("EXERCISE_FORBIDDEN");
    });

    it.each([
      { measure: "duration", used: true, saved: false },
      { measure: "duration", used: false, saved: true },
      { measure: "repetition", used: true, saved: true },
    ] as const)("changes how it is measured only before it is used: %j", async (example) => {
      mockExerciseRepo.getExerciseRaw.mockResolvedValue(existingExercise);
      mockExerciseRepo.isExerciseUsed.mockResolvedValue(example.used);
      mockExerciseRepo.updateExercise.mockResolvedValue(1);
      mockExerciseRepo.getExercise.mockResolvedValue(existingExercise);
      const change = exerciseService.updateOne(exerciseId, userId, { measure: example.measure });
      await (example.saved
        ? expect(change).resolves.toEqual(existingExercise)
        : expect(change).rejects.toMatchObject({ status: 409, code: "EXERCISE_MEASURE_IN_USE" }));
    });

    it("compares a new second Vibe with the stored main one", async () => {
      mockExerciseRepo.getExerciseRaw.mockResolvedValue(existingExercise);
      await expect(
        exerciseService.updateOne(exerciseId, userId, { second_vibe: "strength" }),
      ).rejects.toMatchObject({ status: 422 });
    });

    it("should validate name uniqueness when updating name", async () => {
      const updateDto: UpdateExerciseDTO = {
        name: "Duplicate Name",
      };

      mockExerciseRepo.getExerciseRaw.mockResolvedValue(existingExercise);

      // Configure mock: name is duplicate
      mockDb("exercises");
      if (queryBuilders["exercises"]) {
        queryBuilders["exercises"].first.mockResolvedValue({ id: "other-exercise" });
      }

      await expect(exerciseService.updateOne(exerciseId, userId, updateDto)).rejects.toThrow(
        HttpError,
      );
      await expect(exerciseService.updateOne(exerciseId, userId, updateDto)).rejects.toThrow(
        "EXERCISE_DUPLICATE",
      );
    });
  });

  describe("archiveOne", () => {
    const existingExercise: Exercise = {
      id: exerciseId,
      name: "Existing Exercise",
      ...definition,
      owner_id: userId,
      is_public: false,
      archived_at: null,
    };

    it("should archive exercise successfully", async () => {
      mockExerciseRepo.getExerciseRaw.mockResolvedValue(existingExercise);
      mockExerciseRepo.archiveExercise.mockResolvedValue(1);

      await exerciseService.archiveOne(exerciseId, userId);

      expect(mockExerciseRepo.archiveExercise).toHaveBeenCalledWith(exerciseId);
    });

    it("should throw 404 when exercise not found", async () => {
      mockExerciseRepo.getExerciseRaw.mockResolvedValue(null);

      await expect(exerciseService.archiveOne(exerciseId, userId)).rejects.toThrow(HttpError);
    });

    it("should throw 403 when user does not own exercise", async () => {
      const otherUserExercise: Exercise = {
        ...existingExercise,
        owner_id: "other-user",
      };

      mockExerciseRepo.getExerciseRaw.mockResolvedValue(otherUserExercise);

      await expect(exerciseService.archiveOne(exerciseId, userId)).rejects.toThrow(HttpError);
    });

    it("should allow admin to archive any exercise", async () => {
      const otherUserExercise: Exercise = {
        ...existingExercise,
        owner_id: "other-user",
      };

      mockExerciseRepo.getExerciseRaw.mockResolvedValue(otherUserExercise);
      mockExerciseRepo.archiveExercise.mockResolvedValue(1);

      await exerciseService.archiveOne(exerciseId, userId, true);

      expect(mockExerciseRepo.archiveExercise).toHaveBeenCalled();
    });
  });
});
