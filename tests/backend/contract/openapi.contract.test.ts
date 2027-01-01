import { z, type ZodTypeAny } from "zod";
import {
  StartRegistrationSchema,
  RegistrationIntentSchema,
  CompleteRegistrationSchema,
  LoginSchema,
  ForgotPasswordSchema,
  ResetPasswordSchema,
  ResendVerificationSchema,
  Verify2FALoginSchema,
} from "../../../apps/backend/src/modules/auth/auth.schemas.js";
import {
  CreateSessionSchema,
  SessionExerciseInputSchema,
  SessionSetInputSchema,
  SessionBlockInputSchema,
  UpdateSessionSchema,
  RecordSetSchema,
  AddSetSchema,
  AddExerciseSchema,
  CorrectSessionSchema,
} from "../../../apps/backend/src/modules/sessions/sessions.controller.js";
import {
  FEED_BLOCK_PAGE_DEFAULT_LIMIT,
  FEED_BLOCK_PAGE_MAX_LIMIT,
  ReportFeedItemSchema,
} from "../../../apps/backend/src/modules/feed/feed.schemas.js";
import { PROGRESS_PHOTO_PAGE_LIMITS } from "../../../apps/backend/src/modules/users/users.body-progress.schemas.js";
import { shareLinksRouter } from "../../../apps/backend/src/modules/share-links/share-links.routes.js";
import {
  SHARE_LINK_PAGE_DEFAULT_LIMIT,
  SHARE_LINK_PAGE_MAX_LIMIT,
  createShareLinkSchema,
} from "../../../apps/backend/src/modules/share-links/share-links.schemas.js";
import {
  UpdateProfileSchema,
  UpdatePreferencesSchema,
  CreateUserSchema,
} from "../../../apps/backend/src/modules/users/users.controller.js";
import {
  createExerciseSchema,
  updateExerciseSchema,
} from "../../../apps/backend/src/modules/exercises/exercise.controller.js";
import { UpdateVibeformPreferencesSchema } from "../../../apps/backend/src/modules/vibeforms/vibeforms.schemas.js";
import { ClientErrorReportSchema } from "../../../apps/backend/src/modules/client-errors/client-errors.schemas.js";
import {
  SESSION_CALORIES_MAX,
  SESSION_DURATION_LIMITS,
} from "../../../apps/backend/src/modules/sessions/sessions.schedule.js";
import {
  HEART_RATE_LIMITS,
  SESSION_TEXT_LIMITS,
} from "../../../apps/backend/src/modules/sessions/sessions.normalization.js";
import { INTAKE_LIMITS } from "../../../apps/backend/src/modules/sessions/sessions.intake.service.js";
import {
  SESSION_BLOCK_KINDS,
  SESSION_BLOCK_LIMITS,
} from "../../../apps/backend/src/modules/sessions/sessions.blocks.js";
import {
  WORKOUT_LIST_DEFAULT_LIMIT,
  WORKOUT_LIST_MAX_LIMIT,
  WORKOUT_NAME_LIMITS,
  planWorkoutSchema,
  saveWorkoutSchema,
  updateWorkoutSchema,
} from "../../../apps/backend/src/modules/workouts/workouts.schemas.js";
import {
  PROGRAM_LIMITS,
  PROGRAM_PHASE_KINDS,
} from "../../../apps/backend/src/modules/programs/programs.schemas.js";
import {
  createAttributeSchema,
  MEASUREMENT_HISTORY_LIMITS,
  valueSchema,
  visibilitySchema,
} from "../../../apps/backend/src/modules/measurements/measurements.controller.js";
import { giveTrackingConsentSchema } from "../../../apps/backend/src/modules/consent/tracking-consent.schemas.js";
import { journalRouter } from "../../../apps/backend/src/modules/journal/journal.routes.js";
import { saveJournalEntrySchema } from "../../../apps/backend/src/modules/journal/journal.schemas.js";
import { fastsRouter } from "../../../apps/backend/src/modules/fasts/fasts.routes.js";
import {
  startFastSchema,
  updateFastSchema,
} from "../../../apps/backend/src/modules/fasts/fasts.schemas.js";
import { weightImportSchema } from "../../../apps/backend/src/modules/measurements/measurements.controller.js";
import { measurementsRouter } from "../../../apps/backend/src/modules/measurements/measurements.routes.js";
import openApiSpec from "../../../apps/backend/openapi/openapi.json";

type SchemaMapEntry = {
  name: string;
  schema: ZodTypeAny;
};

const CONTRACT_SCHEMAS: SchemaMapEntry[] = [
  { name: "StartRegistrationRequest", schema: StartRegistrationSchema },
  { name: "RegistrationIntentRequest", schema: RegistrationIntentSchema },
  { name: "CompleteRegistrationRequest", schema: CompleteRegistrationSchema },
  { name: "LoginRequest", schema: LoginSchema },
  { name: "ForgotPasswordRequest", schema: ForgotPasswordSchema },
  { name: "ResetPasswordRequest", schema: ResetPasswordSchema },
  { name: "ResendVerificationRequest", schema: ResendVerificationSchema },
  { name: "Verify2FALoginRequest", schema: Verify2FALoginSchema },
  { name: "SessionCreateRequest", schema: CreateSessionSchema },
  { name: "SessionUpdateRequest", schema: UpdateSessionSchema },
  { name: "SessionExerciseInput", schema: SessionExerciseInputSchema },
  { name: "SessionSetInput", schema: SessionSetInputSchema },
  { name: "SessionBlockInput", schema: SessionBlockInputSchema },
  { name: "RecordSetRequest", schema: RecordSetSchema },
  { name: "AddSetRequest", schema: AddSetSchema },
  { name: "AddExerciseRequest", schema: AddExerciseSchema },
  { name: "CorrectSessionRequest", schema: CorrectSessionSchema },
  { name: "ReportFeedItemRequest", schema: ReportFeedItemSchema },
  { name: "UpdateProfileRequest", schema: UpdateProfileSchema },
  { name: "UpdatePreferencesRequest", schema: UpdatePreferencesSchema },
  { name: "CreateUserRequest", schema: CreateUserSchema },
  { name: "GiveTrackingConsentRequest", schema: giveTrackingConsentSchema },
  { name: "SaveJournalEntryRequest", schema: saveJournalEntrySchema },
  { name: "StartFastRequest", schema: startFastSchema },
  { name: "UpdateFastRequest", schema: updateFastSchema },
  { name: "WeightImportRequest", schema: weightImportSchema },
  { name: "CreateExerciseRequest", schema: createExerciseSchema },
  { name: "UpdateExerciseRequest", schema: updateExerciseSchema },
  { name: "UpdateVibeformPreferencesRequest", schema: UpdateVibeformPreferencesSchema },
  { name: "ClientErrorReportRequest", schema: ClientErrorReportSchema },
  { name: "CreateShareLinkRequest", schema: createShareLinkSchema },
  { name: "SaveWorkoutRequest", schema: saveWorkoutSchema },
  { name: "UpdateWorkoutRequest", schema: updateWorkoutSchema },
  { name: "PlanWorkoutRequest", schema: planWorkoutSchema },
  { name: "CreateMeasurementAttributeRequest", schema: createAttributeSchema },
  { name: "AddMeasurementValueRequest", schema: valueSchema },
  { name: "UpdateMeasurementVisibilityRequest", schema: visibilitySchema },
];

type JsonSchemaObject = {
  properties?: Record<string, any>;
  required?: string[];
};

function extractSchemaFromZod(entry: SchemaMapEntry): JsonSchemaObject {
  const result = z.toJSONSchema(entry.schema, {
    target: "openapi-3.0",
    io: "input",
    unrepresentable: "any",
  }) as JsonSchemaObject;

  return {
    properties: result.properties ?? {},
    required: result.required ?? [],
  };
}
function extractSchemaFromOpenApi(name: string): JsonSchemaObject {
  const schema = (openApiSpec as any).components?.schemas?.[name];
  if (!schema) {
    throw new Error(`OpenAPI schema "${name}" is not defined`);
  }
  return {
    properties: schema.properties ?? {},
    required: schema.required ?? [],
  };
}

describe("OpenAPI contract alignment", () => {
  for (const entry of CONTRACT_SCHEMAS) {
    it(`matches OpenAPI schema for ${entry.name}`, () => {
      const zodSchema = extractSchemaFromZod(entry);
      const openApiSchema = extractSchemaFromOpenApi(entry.name);

      const zodKeys = Object.keys(zodSchema.properties ?? {}).sort();
      const openApiKeys = Object.keys(openApiSchema.properties ?? {}).sort();

      expect(openApiKeys).toEqual(zodKeys);

      const zodRequired = [...(zodSchema.required ?? [])].sort();
      const openApiRequired = [...(openApiSchema.required ?? [])].sort();

      expect(openApiRequired).toEqual(zodRequired);

      for (const key of zodKeys) {
        const expected = zodSchema.properties?.[key] ?? {};
        const received = openApiSchema.properties?.[key] ?? {};

        if (expected?.type) {
          expect(received?.type).toBe(expected.type);
        }
        if (expected?.format) {
          expect(received?.format).toBe(expected.format);
        }
        if (Array.isArray(expected?.enum)) {
          expect(received?.enum).toEqual(expected.enum);
        }
        if (expected?.items?.type && !received?.items?.$ref) {
          expect(received?.items?.type).toBe(expected.items.type);
        }
        if (expected?.properties) {
          expect(Object.keys(received?.properties ?? {}).sort()).toEqual(
            Object.keys(expected.properties).sort(),
          );
        }
      }
    });
  }

  it("documents PATCH /sessions/{id} with its request body and the 422 overlap contract", () => {
    const operation = (openApiSpec as any).paths?.["/sessions/{id}"]?.patch;
    const refOf = (status: number) =>
      operation?.responses?.[status]?.content?.["application/json"]?.schema?.$ref;

    expect(operation?.requestBody?.content?.["application/json"]?.schema?.$ref).toBe(
      "#/components/schemas/SessionUpdateRequest",
    );
    expect(refOf(200)).toBe("#/components/schemas/SessionWithExercises");
    expect(refOf(422)).toBe("#/components/schemas/ScheduleConflictResponse");
    for (const status of [400, 401, 404, 409, 429]) {
      expect(operation?.responses).toHaveProperty(String(status));
    }

    const conflict = (openApiSpec as any).components.schemas.ScheduleConflictResponse.properties
      .error;
    expect(conflict.properties.code.enum).toEqual(["E.SESSION.SCHEDULE_CONFLICT"]);
    expect(conflict.required).toContain("details");
    expect(conflict.properties.details.required).toEqual(["conflictingSessionIds"]);
    expect(conflict.properties.details.properties.conflictingSessionIds.items).toEqual({
      type: "string",
      format: "uuid",
    });
  });

  it("documents the session length on updates and responses within the server's bounds", () => {
    const schemas = (openApiSpec as any).components.schemas;
    for (const name of ["SessionCreateRequest", "SessionUpdateRequest", "SessionWithExercises"]) {
      expect(schemas[name].properties.planned_duration_min).toMatchObject({
        type: "integer",
        minimum: SESSION_DURATION_LIMITS.min,
        maximum: SESSION_DURATION_LIMITS.max,
      });
    }
  });

  it("documents a set's heart rate within the server's bounds (issue 89)", () => {
    const schemas = (openApiSpec as any).components.schemas;
    const responseSet =
      schemas.SessionWithExercises.properties.exercises.items.properties.sets.items;
    for (const set of [schemas.SessionSetInput, schemas.RecordSetRequest, responseSet]) {
      expect(set.properties.heart_rate_bpm).toMatchObject({
        type: "integer",
        minimum: HEART_RATE_LIMITS.min,
        maximum: HEART_RATE_LIMITS.max,
      });
    }
  });

  it("documents session and set note lengths within the server's limits (ADR-044)", () => {
    const schemas = (openApiSpec as any).components.schemas;
    for (const name of ["SessionCreateRequest", "SessionUpdateRequest"]) {
      for (const field of ["notes", "result_note"]) {
        expect(schemas[name].properties[field]).toMatchObject({
          type: "string",
          maxLength: SESSION_TEXT_LIMITS.noteMaxLength,
        });
      }
    }
    expect(schemas.SessionExerciseInput.properties.notes.maxLength).toBe(
      SESSION_TEXT_LIMITS.noteMaxLength,
    );
    for (const set of [schemas.SessionSetInput, schemas.RecordSetRequest]) {
      expect(set.properties.notes.maxLength).toBe(SESSION_TEXT_LIMITS.setNoteMaxLength);
    }
  });

  it("documents calories of a finished workout within the server's limit (ADR-086)", () => {
    const schemas = (openApiSpec as any).components.schemas;
    for (const name of ["SessionCreateRequest", "SessionUpdateRequest"]) {
      expect(schemas[name].properties.calories.maximum).toBe(SESSION_CALORIES_MAX);
    }
  });

  it("documents workout intake within the server's limits (ADR-045)", () => {
    const schemas = (openApiSpec as any).components.schemas;
    const entry = schemas.SessionIntakeEntryInput;
    expect(entry.properties.kind.enum).toEqual(["water", "energy"]);
    expect(entry.properties.amount.maximum).toBe(
      Math.max(INTAKE_LIMITS.waterMaxMl, INTAKE_LIMITS.energyMaxKcal),
    );
    expect(entry.description).toContain(`at most ${INTAKE_LIMITS.waterMaxMl}`);
    expect(entry.description).toContain(`at most ${INTAKE_LIMITS.energyMaxKcal}`);
    expect(schemas.SessionCreateRequest.properties.intake.maxItems).toBe(
      INTAKE_LIMITS.maxEntriesPerLog,
    );
    const paths = (openApiSpec as any).paths;
    expect(Object.keys(paths["/sessions/{id}/intake"])).toEqual(["post"]);
    expect(Object.keys(paths["/sessions/{id}/intake/{entryId}"])).toEqual(["delete"]);
    expect(schemas.SessionWithExercises.properties.intake).toMatchObject({ nullable: true });
  });

  it("documents interval and circuit blocks within the server's limits (ADR-046)", () => {
    const schemas = (openApiSpec as any).components.schemas;
    for (const block of [schemas.SessionBlockInput, schemas.SessionBlock]) {
      expect(block.properties.kind.enum).toEqual([...SESSION_BLOCK_KINDS]);
      expect(block.properties.rounds.maximum).toBe(SESSION_BLOCK_LIMITS.maxRounds);
      expect(block.properties.work_sec.minimum).toBe(SESSION_BLOCK_LIMITS.minWorkSec);
      expect(block.properties.work_sec.maximum).toBe(SESSION_BLOCK_LIMITS.maxWorkSec);
      expect(block.properties.rest_sec.maximum).toBe(SESSION_BLOCK_LIMITS.maxRestSec);
      expect(block.properties.round_rest_sec.maximum).toBe(SESSION_BLOCK_LIMITS.maxRestSec);
      expect(block.properties.name.maxLength).toBe(SESSION_BLOCK_LIMITS.nameMaxLength);
    }
    for (const request of [schemas.SessionCreateRequest, schemas.SessionUpdateRequest]) {
      expect(request.properties.blocks.maxItems).toBe(SESSION_BLOCK_LIMITS.maxBlocks);
      expect(request.properties.blocks.description).toContain(
        `at least ${SESSION_BLOCK_LIMITS.minCircuitMembers}`,
      );
    }
    expect(schemas.SessionExerciseInput.properties.block_ref).toMatchObject({ nullable: true });
    expect(schemas.SessionWithExercises.properties.blocks.items.$ref).toBe(
      "#/components/schemas/SessionBlock",
    );
  });

  it("documents the owner-only workout photo (ADR-044)", () => {
    const paths = (openApiSpec as any).paths;
    expect(Object.keys(paths["/sessions/{id}/photo"]).sort()).toEqual(["delete", "post"]);
    expect(paths["/sessions/{id}/photo/{photoId}"].get.responses[200]).toBeDefined();
    const photo = (openApiSpec as any).components.schemas.SessionWithExercises.properties.photo;
    expect(photo).toMatchObject({
      nullable: true,
      allOf: [{ $ref: "#/components/schemas/SessionPhoto" }],
    });
  });

  it("documents reusable workouts within the server's limits (ADR-052)", () => {
    const schemas = (openApiSpec as any).components?.schemas ?? {};
    for (const name of ["SaveWorkoutRequest", "UpdateWorkoutRequest", "WorkoutCard"]) {
      expect(schemas[name]?.properties?.name).toMatchObject({
        minLength: WORKOUT_NAME_LIMITS.minLength,
        maxLength: WORKOUT_NAME_LIMITS.maxLength,
      });
    }
    expect(schemas.WorkoutListResponse?.properties?.limit?.maximum).toBe(WORKOUT_LIST_MAX_LIMIT);

    const paths = (openApiSpec as any).paths ?? {};
    const listLimit = paths["/workouts"]?.get?.parameters?.find(
      (parameter: { name: string }) => parameter.name === "limit",
    );
    expect(listLimit?.schema?.maximum).toBe(WORKOUT_LIST_MAX_LIMIT);
    expect(listLimit?.schema?.default).toBe(WORKOUT_LIST_DEFAULT_LIMIT);
    expect(Object.keys(paths["/workouts"]?.post?.responses ?? {})).toEqual(
      expect.arrayContaining(["200", "201", "422"]),
    );
    expect(
      paths["/workouts/{id}/plan"]?.post?.responses?.[422]?.content?.["application/json"]?.schema
        ?.$ref,
    ).toBe("#/components/schemas/ScheduleConflictResponse");
    expect(Object.keys(paths["/workouts/{id}"] ?? {}).sort()).toEqual(["delete", "get", "patch"]);
  });

  it("documents training programs within the server's limits (ADR-081)", () => {
    const { schemas } = (openApiSpec as any).components;
    const variant = schemas.ProgramVariantInput.properties;
    const session = variant.weeks.items.properties.sessions.items.properties;
    expect(variant.sessions_per_week).toMatchObject({
      minimum: PROGRAM_LIMITS.sessionsPerWeek.min,
      maximum: PROGRAM_LIMITS.sessionsPerWeek.max,
    });
    expect(variant.weeks).toMatchObject({
      minItems: PROGRAM_LIMITS.weeks.min,
      maxItems: PROGRAM_LIMITS.weeks.max,
    });
    expect(variant.phases.items.properties.kind.enum).toEqual([...PROGRAM_PHASE_KINDS]);
    expect(session.load_factor).toMatchObject({
      minimum: PROGRAM_LIMITS.loadFactor.min,
      maximum: PROGRAM_LIMITS.loadFactor.max,
    });
    for (const name of ["CreateProgramRequest", "UpdateProgramRequest"]) {
      expect(schemas[name].properties.variants).toMatchObject({
        minItems: PROGRAM_LIMITS.variants.min,
        maxItems: PROGRAM_LIMITS.variants.max,
      });
      expect(schemas[name].properties.description.maxLength).toBe(
        PROGRAM_LIMITS.descriptionMaxLength,
      );
    }
  });

  it.each([
    ["measurements", measurementsRouter],
    ["journal", journalRouter],
    ["fasts", fastsRouter],
    ["share-links", shareLinksRouter],
  ])("documents every route under /%s, and only those", (mount, router) => {
    const served = router.stack
      .flatMap(({ route }) =>
        route
          ? route.stack
              .filter(({ method }) => method)
              .map(({ method }) => `${method} /${mount}${route.path === "/" ? "" : route.path}`)
          : [],
      )
      .map((operation) => operation.replace(/:(\w+)/g, "{$1}"));
    const documented = Object.entries((openApiSpec as any).paths)
      .filter(([path]) => path === `/${mount}` || path.startsWith(`/${mount}/`))
      .flatMap(([path, operations]) =>
        Object.keys(operations as object).map((method) => `${method} ${path}`),
      );

    expect(documented.sort()).toEqual([...new Set(served)].sort());
  });

  it.each([
    ["/share-links", SHARE_LINK_PAGE_DEFAULT_LIMIT, SHARE_LINK_PAGE_MAX_LIMIT],
    ["/feed/blocks", FEED_BLOCK_PAGE_DEFAULT_LIMIT, FEED_BLOCK_PAGE_MAX_LIMIT],
    [
      "/users/me/body-progress/photos",
      PROGRESS_PHOTO_PAGE_LIMITS.defaultLimit,
      PROGRESS_PHOTO_PAGE_LIMITS.maxLimit,
    ],
  ])("documents the page size of %s within the server's limits", (path, fallback, maximum) => {
    const limit = (openApiSpec as any).paths[path].get.parameters.find(
      (parameter: { name: string }) => parameter.name === "limit",
    );
    expect(limit.schema).toMatchObject({ default: fallback, maximum });
  });

  it("documents measurement lengths and history within the server's limits", () => {
    const { components, paths } = openApiSpec as any;
    const server = z.toJSONSchema(createAttributeSchema, { target: "openapi-3.0", io: "input" });
    const documented = components.schemas.CreateMeasurementAttributeRequest.properties;
    for (const field of ["key", "label", "description", "granularity"]) {
      const { minLength, maxLength } = (server.properties as any)[field];
      expect([documented[field].minLength, documented[field].maxLength]).toEqual([
        minLength,
        maxLength,
      ]);
    }
    for (const collection of ["biometrics", "performance"]) {
      const limit = paths[
        `/measurements/${collection}/attributes/{attributeId}/values`
      ].get.parameters.find((parameter: { name: string }) => parameter.name === "limit");
      expect(limit.schema).toMatchObject({
        default: MEASUREMENT_HISTORY_LIMITS.default,
        maximum: MEASUREMENT_HISTORY_LIMITS.max,
      });
    }
  });

  it("keeps calculated Vibeform fields read-only on the preference update operation", () => {
    const operation = (openApiSpec as any).paths?.["/vibeforms/me/preferences"]?.put;
    const requestReference = operation?.requestBody?.content?.["application/json"]?.schema?.$ref;
    const requestSchema = (openApiSpec as any).components.schemas.UpdateVibeformPreferencesRequest;

    expect(requestReference).toBe("#/components/schemas/UpdateVibeformPreferencesRequest");
    expect(Object.keys(requestSchema.properties).sort()).toEqual(
      ["bodyProfile", "motionEnabled", "templateCode", "useBodyMeasurements"].sort(),
    );
    expect(requestSchema.additionalProperties).toBe(false);
    expect(requestSchema.properties).not.toHaveProperty("metrics");
    expect(requestSchema.properties).not.toHaveProperty("calculationVersion");
  });
});
