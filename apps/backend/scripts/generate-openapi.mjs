import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { withShortFormRoutes } from "./openapi-routes.mjs";

/** Mirrors VIBEFORM_TEMPLATE_VERSIONS; the OpenAPI contract test compares them. */
const VIBEFORM_TEMPLATE_CODES = ["flow", "standard", "broad", "slender"];
const API_VERSION = process.env.API_VERSION ?? "1.0.0";

const info = {
  title: "FitVibe API",
  version: API_VERSION,
  description:
    "OpenAPI specification for the FitVibe REST API. A test compares it with the routes and the request validation of the server.",
  contact: {
    name: "FitVibe Engineering",
    url: "https://fitvibe.app",
    email: "engineering@fitvibe.app",
  },
  license: {
    name: "MIT",
    url: "https://opensource.org/licenses/MIT",
  },
};

const jsonContent = (schemaRef) => ({
  content: {
    "application/json": {
      schema: {
        $ref: schemaRef,
      },
    },
  },
});

const bearerAuth = {
  bearerAuth: [],
};

const sessionIdParameter = {
  name: "id",
  in: "path",
  required: true,
  schema: { type: "string", format: "uuid" },
};

// Mirrors the zod schemas in sessions.controller.ts; tests/backend/contract checks them.
const nullable = (schema) => ({ ...schema, nullable: true });
const intervalString = nullable({
  type: "string",
  description: "ISO-8601 duration (e.g. PT90S) or HH:MM[:SS].",
});
const plannedAttributes = {
  sets: nullable({ type: "integer", minimum: 0 }),
  reps: nullable({ type: "integer", minimum: 0 }),
  load: nullable({ type: "number", minimum: 0 }),
  distance_m: nullable({ type: "number", minimum: 0 }),
  duration: intervalString,
  rpe: nullable({ type: "integer", minimum: 1, maximum: 10 }),
  rest: intervalString,
  extras: { type: "object", additionalProperties: true },
};
// ADR-042: a set's prescription; the top-level set fields hold performed values.
const plannedSetValuesObject = nullable({
  type: "object",
  description: "The set's prescription (targets). Performed values are the top-level set fields.",
  properties: {
    reps: nullable({ type: "integer", minimum: 0 }),
    weight_kg: nullable({ type: "number", minimum: 0 }),
    distance_m: nullable({ type: "number", minimum: 0 }),
    duration_sec: nullable({ type: "integer", minimum: 0 }),
    rpe: nullable({ type: "integer", minimum: 1, maximum: 10 }),
    rest_sec: nullable({ type: "integer", minimum: 0 }),
  },
  additionalProperties: false,
});
const setStatusSchema = {
  type: "string",
  enum: ["planned", "completed", "skipped"],
  description: "Only completed sets are performed work and count for scoring (ADR-042).",
};
const setSourceSchema = {
  type: "string",
  enum: ["prescribed", "added"],
  description: "prescribed: part of the plan; added: added while training.",
};
const exerciseStatusSchema = {
  type: "string",
  enum: ["planned", "skipped"],
  description:
    "An exercise is done when its sets are; skipped is an explicit athlete action (ADR-043).",
};
// Mirrors SESSION_SIZE_LIMITS and SESSION_DURATION_LIMITS of the sessions module.
const sessionSizeLimits = { exercises: 50, setsPerExercise: 100, sets: 5000 };
// Mirrors SESSION_CALORIES_MAX.
const sessionCalories = nullable({
  type: "integer",
  minimum: 0,
  maximum: 20000,
  description:
    "Energy the athlete used, in kilocalories (ADR-086). Only when the session is, or becomes, completed (400 E.SESSION.CALORIES_WITHOUT_RESULT otherwise). Editable on a completed session.",
});
const sessionDurationLimits = { minimum: 5, maximum: 720 };
const correctedIds = {
  type: "array",
  maxItems: sessionSizeLimits.sets,
  items: { type: "string", format: "uuid" },
};
const executionErrors = {
  400: {
    description: "Invalid body (zod field report).",
    ...jsonContent("#/components/schemas/ValidationErrorResponse"),
  },
  401: {
    description: "Missing or invalid access token.",
    ...jsonContent("#/components/schemas/ErrorResponse"),
  },
  403: { description: "CSRF check failed.", ...jsonContent("#/components/schemas/ErrorResponse") },
  404: {
    description: "`E.SESSION.NOT_FOUND`, or the set/exercise is not part of this workout.",
    ...jsonContent("#/components/schemas/ErrorResponse"),
  },
  409: {
    description: "`E.SESSION.NOT_ACTIVE`: the workout is not in progress.",
    ...jsonContent("#/components/schemas/ErrorResponse"),
  },
  429: {
    description: "`RATE_LIMITED`; see `Retry-After`.",
    ...jsonContent("#/components/schemas/ErrorResponse"),
  },
};
const pathUuid = (name) => ({
  name,
  in: "path",
  required: true,
  schema: { type: "string", format: "uuid" },
});
// Body and performance measurements (E21). Pinned to the schemas and limits in
// measurements.controller.ts by the contract test.
const measurementUnitTypes = [
  "length",
  "weight",
  "volume",
  "ratio",
  "count",
  "time",
  "power",
  "percentage",
];
const measurementHistoryLimit = { minimum: 1, maximum: 100, default: 10 };
const eitherError = (description) => ({
  description,
  content: {
    "application/json": {
      schema: {
        oneOf: [
          { $ref: "#/components/schemas/ValidationErrorResponse" },
          { $ref: "#/components/schemas/ErrorResponse" },
        ],
      },
    },
  },
});
const described = (description, name) => ({
  description,
  ...jsonContent(`#/components/schemas/${name}`),
});
const measurementErrors = {
  401: described("Missing or invalid access token.", "ErrorResponse"),
  429: described("`RATE_LIMITED`; see `Retry-After`.", "ErrorResponse"),
};
const measurementNotFound = described(
  "`MEASUREMENT_ATTRIBUTE_NOT_FOUND`: no such definition in this category.",
  "ErrorResponse",
);

/** Biometric and performance measurements share one contract under two collections. */
function measurementPaths(collection, kind) {
  const base = `/measurements/${collection}/attributes`;
  const shared = { tags: ["Measurements"], security: [bearerAuth] };
  return {
    [base]: {
      get: {
        ...shared,
        summary: `List ${kind} measurements with the current user's latest values`,
        description:
          "Leaves out definitions the user has hidden unless `includeHidden` is true. A derived value is calculated from its two sources on every read.",
        parameters: [
          { name: "q", in: "query", description: "Search text.", schema: { type: "string" } },
          {
            name: "lang",
            in: "query",
            description: "Language of the names. Without a translation the stored label is used.",
            schema: { type: "string", minLength: 2, maxLength: 10 },
          },
          { name: "includeHidden", in: "query", schema: { type: "boolean", default: false } },
          {
            name: "asOf",
            in: "query",
            description: "Answer with the newest values up to this moment instead of today's.",
            schema: { type: "string", format: "date-time" },
          },
        ],
        responses: {
          200: described("The measurements.", "MeasurementAttributeList"),
          400: described("Invalid query (zod field report).", "ValidationErrorResponse"),
          ...measurementErrors,
        },
      },
      post: {
        ...shared,
        summary: `Create a ${kind} measurement definition (admin)`,
        "x-required-role": "admin",
        description:
          "A derived definition names two different recorded definitions of the same category (US-21.4).",
        requestBody: {
          required: true,
          ...jsonContent("#/components/schemas/CreateMeasurementAttributeRequest"),
        },
        responses: {
          201: described("The new definition.", "MeasurementAttributeResponse"),
          400: eitherError(
            "Invalid body, `MEASUREMENT_LABEL_REQUIRED`, `MEASUREMENT_RANGE_INVALID` or `MEASUREMENT_DERIVED_INVALID`.",
          ),
          403: described("The user is not an admin, or the CSRF check failed.", "ErrorResponse"),
          409: described(
            "`MEASUREMENT_DUPLICATE`: a definition has this name or key already.",
            "ErrorResponse",
          ),
          ...measurementErrors,
        },
      },
    },
    [`${base}/{attributeId}/values`]: {
      get: {
        ...shared,
        summary: `List the current user's recorded values of one ${kind} measurement`,
        description: "Newest first. Derived measurements have no recorded values.",
        parameters: [
          pathUuid("attributeId"),
          {
            name: "limit",
            in: "query",
            schema: { type: "integer", ...measurementHistoryLimit },
          },
        ],
        responses: {
          200: described("The recorded values.", "MeasurementValueList"),
          400: described("Invalid ID or limit (zod field report).", "ValidationErrorResponse"),
          404: measurementNotFound,
          ...measurementErrors,
        },
      },
      post: {
        ...shared,
        summary: `Record a ${kind} measurement for the current user`,
        parameters: [pathUuid("attributeId")],
        requestBody: {
          required: true,
          ...jsonContent("#/components/schemas/AddMeasurementValueRequest"),
        },
        responses: {
          201: described("The recorded value.", "MeasurementValueResponse"),
          400: eitherError(
            "Invalid ID or body, `MEASUREMENT_OUT_OF_RANGE`, `MEASUREMENT_DATE_IN_FUTURE` or `MEASUREMENT_DERIVED_READONLY`.",
          ),
          403: described(
            "`MEASUREMENT_NOT_ENABLED`: the user has hidden this measurement; or the CSRF check failed.",
            "ErrorResponse",
          ),
          404: measurementNotFound,
          ...measurementErrors,
        },
      },
    },
    [`${base}/{attributeId}/visibility`]: {
      put: {
        ...shared,
        summary: `Show or hide a ${kind} measurement for the current user`,
        description: "Hiding a measurement keeps its recorded values.",
        parameters: [pathUuid("attributeId")],
        requestBody: {
          required: true,
          ...jsonContent("#/components/schemas/UpdateMeasurementVisibilityRequest"),
        },
        responses: {
          204: { description: "Saved." },
          400: described("Invalid ID or body (zod field report).", "ValidationErrorResponse"),
          403: described("CSRF check failed.", "ErrorResponse"),
          404: measurementNotFound,
          ...measurementErrors,
        },
      },
    },
  };
}
// A completed set's heart rate (issue 89). The contract test pins these bounds to
// HEART_RATE_LIMITS in sessions.normalization.ts.
/** How long a set of a live workout took (ADR-043). */
const workSec = nullable({
  type: "integer",
  minimum: 0,
  description:
    "Seconds worked on a completed set, without rest and pauses. Only live workouts measure it.",
});

const heartRateBpm = nullable({ type: "integer", minimum: 20, maximum: 250 });
/** Performed values of a set in a correction (ADR-073). */
const correctedSetValues = {
  reps: nullable({ type: "integer", minimum: 0 }),
  weight_kg: nullable({ type: "number", minimum: 0 }),
  distance_m: nullable({ type: "number", minimum: 0 }),
  duration_sec: nullable({ type: "integer", minimum: 0 }),
  rpe: nullable({ type: "integer", minimum: 1, maximum: 10 }),
  heart_rate_bpm: heartRateBpm,
};
// Free text of a session or exercise, and of a set. Pinned to SESSION_TEXT_LIMITS
// in sessions.normalization.ts by the contract test.
const sessionNote = nullable({ type: "string", maxLength: 1000 });
const setNote = nullable({ type: "string", maxLength: 500 });
// Workout intake (ADR-045). Pinned to INTAKE_LIMITS in sessions.intake.service.ts
// by the contract test.
const intakeLimits = { waterMaxMl: 5000, energyMaxKcal: 5000, maxEntriesPerLog: 20 };
const intakeEntryInput = {
  type: "object",
  description: `Water in millilitres (at most ${intakeLimits.waterMaxMl}) or food energy in kilocalories (at most ${intakeLimits.energyMaxKcal}). Not the workout's own calories.`,
  properties: {
    kind: { type: "string", enum: ["water", "energy"] },
    amount: { type: "integer", minimum: 1, maximum: intakeLimits.waterMaxMl },
  },
  required: ["kind", "amount"],
  additionalProperties: false,
};
// Interval and circuit blocks (ADR-046). Pinned to SESSION_BLOCK_LIMITS in
// sessions.blocks.ts by the contract test.
const blockLimits = {
  maxRounds: 50,
  minWorkSec: 1,
  maxWorkSec: 3600,
  maxRestSec: 3600,
  nameMaxLength: 100,
  minCircuitMembers: 2,
  maxBlocks: 50,
};
const blockKindSchema = {
  type: "string",
  enum: ["interval", "circuit"],
  description:
    "interval: timed work and rest for each member (work_sec required). circuit: the members back to back.",
};
const blockRestSec = nullable({ type: "integer", minimum: 0, maximum: blockLimits.maxRestSec });
const blockValueProperties = {
  kind: blockKindSchema,
  name: nullable({ type: "string", maxLength: blockLimits.nameMaxLength }),
  rounds: { type: "integer", minimum: 1, maximum: blockLimits.maxRounds },
  work_sec: nullable({
    type: "integer",
    minimum: blockLimits.minWorkSec,
    maximum: blockLimits.maxWorkSec,
    description: "Work per member and round.",
  }),
  rest_sec: { ...blockRestSec, description: "Rest after each member's work." },
  round_rest_sec: { ...blockRestSec, description: "Rest between rounds." },
};
const sessionBlocksInput = {
  type: "array",
  maxItems: blockLimits.maxBlocks,
  items: { $ref: "#/components/schemas/SessionBlockInput" },
  description: `Interval and circuit blocks (ADR-046). Members set block_ref and must follow each other in exercise order; a circuit needs at least ${blockLimits.minCircuitMembers} (422 E.SESSION.INVALID_BLOCK otherwise).`,
};
// The shared image pipeline (services/imageUpload.service.ts).
const imageUploadDescription = "JPEG, PNG, or WebP image up to 5 MB";

const executionOperation = (summary, description, options = {}) => ({
  summary,
  description,
  tags: ["Sessions"],
  security: [bearerAuth],
  parameters: [sessionIdParameter, ...(options.parameters ?? [])],
  ...(options.requestBody ? { requestBody: jsonContent(options.requestBody) } : {}),
  responses: {
    [options.status ?? 200]: {
      description: "The whole workout after the change.",
      ...jsonContent("#/components/schemas/SessionWithExercises"),
    },
    ...executionErrors,
    ...(options.extraResponses ?? {}),
  },
});

const completionOutcomeSchema = {
  type: "string",
  enum: ["completed", "stopped_early"],
  description: "How a completed session ended. Neither outcome counts as failure.",
};

const plannedAttributesObject = nullable({
  type: "object",
  properties: plannedAttributes,
  additionalProperties: false,
});
const actualAttributesObject = nullable({
  type: "object",
  properties: {
    ...plannedAttributes,
    recorded_at: nullable({ type: "string", format: "date-time" }),
  },
  additionalProperties: false,
});

// Reusable workouts (ADR-052); mirrors modules/workouts/workouts.schemas.ts.
const workoutNameLimits = { minLength: 2, maxLength: 100 };
const workoutListLimits = { defaultLimit: 20, maxLimit: 50 };
const workoutIdParameter = pathUuid("id");
const workoutErrors = {
  401: {
    description: "Missing or invalid access token.",
    ...jsonContent("#/components/schemas/ErrorResponse"),
  },
  404: {
    description:
      "`E.WORKOUT.NOT_FOUND`: no such workout, or one the athlete may not see (private, archived, blocked or by an inactive account).",
    ...jsonContent("#/components/schemas/ErrorResponse"),
  },
  429: {
    description: "`RATE_LIMITED`; see `Retry-After`.",
    ...jsonContent("#/components/schemas/ErrorResponse"),
  },
};
// FR-017 (ADR-054 §8, ADR-056): sharing beyond private, publishing, share links,
// public workouts and comments are refused for minors and accounts without a
// date of birth. Mirrors modules/users/users.age-policy.ts.
const ageRestrictedDescription =
  "`E.USER.AGE_RESTRICTED`: the account is under 18 or has no date of birth, so it can't share beyond private (FR-017). Nothing is changed.";
const ageRestrictedError = {
  403: {
    description: ageRestrictedDescription,
    ...jsonContent("#/components/schemas/ErrorResponse"),
  },
};

const workoutValidationError = {
  400: {
    description: "Invalid body or query (`error` is the zod field report).",
    ...jsonContent("#/components/schemas/ValidationErrorResponse"),
  },
};

// The Library's lists of workouts and programs take the same query but for the global list.
const libraryListParameters = (scopes) => [
  {
    name: "scope",
    in: "query",
    required: true,
    schema: { type: "string", enum: scopes },
  },
  {
    name: "limit",
    in: "query",
    schema: {
      type: "integer",
      minimum: 1,
      maximum: workoutListLimits.maxLimit,
      default: workoutListLimits.defaultLimit,
    },
  },
  { name: "offset", in: "query", schema: { type: "integer", minimum: 0, default: 0 } },
];

// Training programs (ADR-081); mirrors PROGRAM_LIMITS in modules/programs/programs.schemas.ts.
const programLimits = {
  descriptionMaxLength: 2000,
  variants: { minItems: 1, maxItems: 10 },
  weeks: { minimum: 1, maximum: 52 },
  sessionsPerWeek: { minimum: 1, maximum: 7 },
  loadFactor: { minimum: 0.1, maximum: 3, multipleOf: 0.01 },
};
const programTypes = ["duration"];
const programPhase = {
  type: "object",
  properties: {
    kind: { type: "string", enum: ["build_up", "strengthening", "tapering"] },
    weeks: { type: "integer", ...programLimits.weeks },
  },
  required: ["kind", "weeks"],
  additionalProperties: false,
};
const programErrors = {
  401: workoutErrors[401],
  404: {
    description:
      "`E.PROGRAM.NOT_FOUND`: no such program, or one the athlete may not see or change (private, archived, blocked or by an inactive account).",
    ...jsonContent("#/components/schemas/ErrorResponse"),
  },
  429: workoutErrors[429],
};
const programVariantErrors = {
  422: {
    description:
      "`E.PROGRAM.INVALID_VARIANT`: a variant breaks a training rule (`details.variantIndex`). `E.PROGRAM.WORKOUT_NOT_FOUND`: the athlete can't see these workouts (`details.workoutIds`).",
    ...jsonContent("#/components/schemas/ErrorResponse"),
  },
};
const workoutInUseError = {
  409: {
    description:
      "`E.WORKOUT.IN_USE`: a training program uses this workout. Remove it from the program first.",
    ...jsonContent("#/components/schemas/ErrorResponse"),
  },
};

// Share links, blocked athletes and progress photos; mirrors SHARE_LINK_PAGE_*,
// FEED_BLOCK_PAGE_* and PROGRESS_PHOTO_PAGE_LIMITS in the backend.
const ownListPageLimits = { defaultLimit: 20, maxLimit: 100 };
const ownListPageParameters = [
  {
    name: "limit",
    in: "query",
    schema: {
      type: "integer",
      minimum: 1,
      maximum: ownListPageLimits.maxLimit,
      default: ownListPageLimits.defaultLimit,
    },
  },
  { name: "offset", in: "query", schema: { type: "integer", minimum: 0, default: 0 } },
];
const ownListPageProperties = {
  total: { type: "integer", minimum: 0 },
  limit: { type: "integer", minimum: 1, maximum: ownListPageLimits.maxLimit },
  offset: { type: "integer", minimum: 0 },
};
const socialErrors = { 401: workoutErrors[401], 429: workoutErrors[429] };
const shareLinkNotFound = {
  404: {
    description:
      "`E.SHARE_LINK.NOT_FOUND`: wrong or revoked, or the workout can't be opened now (private, reopened or deleted, a block between the two athletes, or an owner without an active adult account). The answer never says which.",
    ...jsonContent("#/components/schemas/ErrorResponse"),
  },
};

const vibeCodes = [
  "strength",
  "agility",
  "endurance",
  "explosivity",
  "intelligence",
  "regeneration",
];
const leaderboardScopes = ["global", "friends"];
const leaderboardPeriods = ["week", "month"];
const privacySettingProperties = {
  defaultVisibility: { type: "string", enum: ["private", "public", "followers"] },
  allowFollowers: { type: "boolean" },
  showEmail: { type: "boolean" },
  showWeight: { type: "boolean" },
  showFitnessLevel: { type: "boolean" },
  showOnLeaderboard: {
    type: "boolean",
    description: "Appear on leaderboards to other athletes (ADR-048). Off by default.",
  },
};

const queryParameter = (name, schema, description) => ({
  name,
  in: "query",
  schema,
  ...(description ? { description } : {}),
});

const exerciseIdParameter = {
  name: "id",
  in: "path",
  required: true,
  schema: { type: "string", format: "uuid" },
};

/** Two bounds, both included; a calendar page and some room (utils/days.ts). */
const rangeParameters = (format) =>
  ["from", "to"].map((name) => ({
    ...queryParameter(name, { type: "string", format }, "At most 62 days between `from` and `to`."),
    required: true,
  }));

const journalDate = {
  name: "date",
  in: "path",
  required: true,
  description: "The athlete's calendar day. A day that has begun nowhere yet is refused.",
  schema: { type: "string", format: "date" },
};

const journalScale = (description) => ({
  type: "integer",
  minimum: 1,
  maximum: 5,
  nullable: true,
  default: null,
  description,
});
const journalValues = {
  mood: journalScale("1 very low to 5 very good"),
  stress: journalScale("1 none to 5 very high"),
  sleepQuality: journalScale("1 very poor to 5 very good"),
};

/** FR-018: the Journal, the fasting tracker, the weight import and the calendar's data. */
const trackingErrors = {
  400: described("Invalid date, range or body.", "ErrorResponse"),
  ...measurementErrors,
};
const consentRequired =
  "`E.CONSENT.REQUIRED`: the athlete has not agreed to the current text (ADR-068); " +
  "`E.USER.AGE_RESTRICTED`: no date of birth, or under 13";
const fastErrors = {
  ...trackingErrors,
  403: described(
    "`E.USER.AGE_RESTRICTED`: fasting is for adults; `E.CONSENT.REQUIRED` when starting, " +
      "correcting or ending without consent (ADR-068); or the CSRF check failed.",
    "ErrorResponse",
  ),
};
const fastNotFound = described("`FAST_NOT_FOUND`", "ErrorResponse");
const fastImpossible = described(
  "`FAST_IN_FUTURE`, `FAST_ENDS_BEFORE_START` or `FAST_OVERLAPS`.",
  "ErrorResponse",
);
const journalOperation = { tags: ["Daily tracking"], security: [bearerAuth] };
const body = (name) => ({
  required: true,
  ...jsonContent(`#/components/schemas/${name}`),
});
const inline = (description, properties) => ({
  description,
  content: {
    "application/json": {
      schema: { type: "object", properties, required: Object.keys(properties) },
    },
  },
});
const listOf = (name) => ({ type: "array", items: { $ref: `#/components/schemas/${name}` } });
const weightImport = (summary) => ({
  post: {
    ...journalOperation,
    summary,
    description:
      "CSV with the columns `date` (`YYYY-MM-DD`) and `weight`, at most 2,000 rows. A day that " +
      "already has a weight keeps it.",
    requestBody: body("WeightImportRequest"),
    responses: {
      200: described("Counts, and the rows with errors.", "WeightImportReport"),
      ...trackingErrors,
      400: described(
        "Invalid body, `WEIGHT_IMPORT_COLUMNS`, `WEIGHT_IMPORT_EMPTY` or `WEIGHT_IMPORT_TOO_LONG`.",
        "ErrorResponse",
      ),
      403: described(
        `${consentRequired}; \`MEASUREMENT_NOT_ENABLED\`; or the CSRF check failed.`,
        "ErrorResponse",
      ),
    },
  },
});
const consentAnswer = inline("The consent.", {
  consent: { $ref: "#/components/schemas/TrackingConsent" },
});
const dailyTrackingPaths = {
  "/consent/daily-tracking": {
    get: {
      ...journalOperation,
      summary: "Read the current user's consent to daily tracking",
      responses: { 200: consentAnswer, ...measurementErrors },
    },
    post: {
      ...journalOperation,
      summary: "Agree to the Journal, fasts, imported weights and progress photos being kept",
      description: "Agreeing again keeps the first consent (ADR-068).",
      requestBody: body("GiveTrackingConsentRequest"),
      responses: {
        200: consentAnswer,
        ...trackingErrors,
        403: described(
          "`E.USER.AGE_RESTRICTED`: no date of birth, or under 13; or the CSRF check failed.",
          "ErrorResponse",
        ),
        409: described("`E.CONSENT.VERSION_OUTDATED`: the text has changed.", "ErrorResponse"),
      },
    },
    delete: {
      ...journalOperation,
      summary: "Withdraw the consent and delete the data",
      description:
        "Deletes all Journal entries, all fasts, all weights imported from a file and all progress photos. " +
        "Weights typed by hand stay.",
      responses: {
        204: { description: "Withdrawn and deleted, or there was nothing." },
        ...measurementErrors,
      },
    },
  },
  "/users/me/body-progress/photos": {
    get: {
      ...journalOperation,
      summary: "List the current user's progress photos, newest day first",
      description: "Works without the consent to daily tracking (ADR-071).",
      parameters: [
        queryParameter("day", { type: "string", format: "date" }),
        queryParameter("limit", {
          type: "integer",
          minimum: 1,
          maximum: ownListPageLimits.maxLimit,
          default: ownListPageLimits.defaultLimit,
        }),
        queryParameter("offset", { type: "integer", minimum: 0, default: 0 }),
      ],
      responses: {
        200: inline("One page.", { photos: listOf("ProgressPhoto"), ...ownListPageProperties }),
        ...trackingErrors,
      },
    },
    post: {
      ...journalOperation,
      summary: "Add a progress photo for a day",
      description:
        "The image is scanned for malware, checked to be what it claims, and re-encoded as JPEG without metadata.",
      requestBody: {
        required: true,
        content: {
          "multipart/form-data": {
            schema: {
              type: "object",
              properties: {
                takenOn: {
                  type: "string",
                  format: "date",
                  description: "The day the photo belongs to; not in the future.",
                },
                photo: { type: "string", format: "binary", description: imageUploadDescription },
              },
              required: ["takenOn", "photo"],
            },
          },
        },
      },
      responses: {
        201: described("The photo.", "ProgressPhoto"),
        ...trackingErrors,
        403: described(`${consentRequired}; or the CSRF check failed.`, "ErrorResponse"),
        422: described("The file is not an accepted image.", "ErrorResponse"),
      },
    },
  },
  "/users/me/body-progress/photos/{id}": {
    get: {
      ...journalOperation,
      summary: "The image of a progress photo",
      description: "Owner only: anyone else gets the same 404 as for a photo that doesn't exist.",
      parameters: [pathUuid("id")],
      responses: {
        200: {
          description: "The image; never kept in a cache.",
          content: { "image/jpeg": { schema: { type: "string", format: "binary" } } },
        },
        ...trackingErrors,
        404: described("`E.PROGRESS_PHOTO.NOT_FOUND`", "ErrorResponse"),
      },
    },
    delete: {
      ...journalOperation,
      summary: "Delete a progress photo and its image",
      parameters: [pathUuid("id")],
      responses: {
        204: { description: "Deleted." },
        ...trackingErrors,
        404: described("`E.PROGRESS_PHOTO.NOT_FOUND`", "ErrorResponse"),
      },
    },
  },
  "/journal": {
    get: {
      ...journalOperation,
      summary: "List the current user's Journal entries, oldest first",
      parameters: rangeParameters("date"),
      responses: {
        200: inline("The entries.", { entries: listOf("JournalEntry") }),
        ...trackingErrors,
      },
    },
  },
  "/journal/{date}": {
    put: {
      ...journalOperation,
      summary: "Create or replace the day's Journal entry",
      parameters: [journalDate],
      requestBody: body("SaveJournalEntryRequest"),
      responses: {
        200: inline("The entry.", { entry: { $ref: "#/components/schemas/JournalEntry" } }),
        ...trackingErrors,
        403: described(`${consentRequired}; or the CSRF check failed.`, "ErrorResponse"),
      },
    },
    delete: {
      ...journalOperation,
      summary: "Delete the day's Journal entry",
      parameters: [journalDate],
      responses: { 204: { description: "Deleted, or there was none." }, ...trackingErrors },
    },
  },
  "/fasts": {
    get: {
      ...journalOperation,
      summary: "List finished fasts, newest first",
      parameters: [
        queryParameter("limit", { type: "integer", minimum: 1, maximum: 50, default: 10 }),
        queryParameter("offset", { type: "integer", minimum: 0, default: 0 }),
      ],
      responses: {
        200: inline("One page.", {
          data: listOf("Fast"),
          total: { type: "integer" },
          limit: { type: "integer" },
          offset: { type: "integer" },
        }),
        ...fastErrors,
      },
    },
    post: {
      ...journalOperation,
      summary: "Start a fast, now or at an earlier time",
      description: "After 24 hours a running fast gets one reminder by email; it keeps running.",
      requestBody: body("StartFastRequest"),
      responses: {
        201: inline("The running fast.", { fast: { $ref: "#/components/schemas/Fast" } }),
        ...fastErrors,
        409: described("`FAST_ALREADY_RUNNING`", "ErrorResponse"),
        422: fastImpossible,
      },
    },
  },
  "/fasts/running": {
    get: {
      ...journalOperation,
      summary: "Read the running fast",
      responses: {
        200: inline("The fast, or null.", {
          fast: { nullable: true, allOf: [{ $ref: "#/components/schemas/Fast" }] },
        }),
        ...fastErrors,
      },
    },
  },
  "/fasts/range": {
    get: {
      ...journalOperation,
      summary: "List every fast that touches a range, for the calendar",
      parameters: rangeParameters("date-time"),
      responses: { 200: inline("The fasts.", { fasts: listOf("Fast") }), ...fastErrors },
    },
  },
  "/fasts/{id}": {
    patch: {
      ...journalOperation,
      summary: "Correct a fast's times",
      parameters: [pathUuid("id")],
      requestBody: body("UpdateFastRequest"),
      responses: {
        200: inline("The fast.", { fast: { $ref: "#/components/schemas/Fast" } }),
        ...fastErrors,
        404: fastNotFound,
        422: fastImpossible,
      },
    },
    delete: {
      ...journalOperation,
      summary: "Delete a fast",
      parameters: [pathUuid("id")],
      responses: { 204: { description: "Deleted" }, ...fastErrors, 404: fastNotFound },
    },
  },
  "/fasts/{id}/end": {
    post: {
      ...journalOperation,
      summary: "End a fast now",
      description: "Ending it again keeps the first end.",
      parameters: [pathUuid("id")],
      responses: {
        200: inline("The fast.", { fast: { $ref: "#/components/schemas/Fast" } }),
        ...fastErrors,
        404: fastNotFound,
        422: fastImpossible,
      },
    },
  },
  "/measurements/values": {
    get: {
      ...journalOperation,
      summary: "List everything the current user measured in a range",
      parameters: [
        ...rangeParameters("date-time"),
        queryParameter("lang", { type: "string" }, "Language of the names."),
      ],
      responses: {
        200: inline("The values, oldest first per category.", {
          values: listOf("RecordedMeasurement"),
        }),
        ...trackingErrors,
      },
    },
  },
  "/measurements/weight-import/preview": weightImport("Check a weight file without saving"),
  "/measurements/weight-import": weightImport("Record the valid rows of a weight file"),
  "/sessions/marks": {
    get: {
      ...journalOperation,
      summary: "List what the calendar marks for completed workouts",
      description:
        "Only workouts with a completed set. Cardio means a completed set of the type Endurance, " +
        "Cardio or HIIT; body areas count completed sets by the exercise's muscle group.",
      parameters: rangeParameters("date-time"),
      responses: { 200: inline("The marks.", { marks: listOf("SessionMark") }), ...trackingErrors },
    },
  },
};

const dailyTrackingSchemas = {
  GiveTrackingConsentRequest: {
    type: "object",
    additionalProperties: false,
    properties: {
      version: {
        type: "string",
        minLength: 1,
        maxLength: 10,
        description: "Version of the consent text that was shown.",
      },
    },
    required: ["version"],
  },
  TrackingConsent: {
    type: "object",
    properties: {
      given: { type: "boolean" },
      givenAt: { type: "string", format: "date-time", nullable: true },
      eligible: {
        type: "boolean",
        description: "Whether the date of birth allows consent; false without one.",
      },
      minimumAgeYears: { type: "integer", description: "The youngest age for this consent." },
    },
    required: ["given", "givenAt", "eligible", "minimumAgeYears"],
  },
  SaveJournalEntryRequest: {
    type: "object",
    description: "The whole entry; at least one value.",
    properties: journalValues,
    additionalProperties: false,
  },
  JournalEntry: {
    type: "object",
    properties: { date: { type: "string", format: "date" }, ...journalValues },
    required: ["date", "mood", "stress", "sleepQuality"],
  },
  StartFastRequest: {
    type: "object",
    properties: { startedAt: { type: "string", format: "date-time" } },
    additionalProperties: false,
  },
  UpdateFastRequest: {
    type: "object",
    description: "At least one time.",
    properties: {
      startedAt: { type: "string", format: "date-time" },
      endedAt: { type: "string", format: "date-time" },
    },
    additionalProperties: false,
  },
  Fast: {
    type: "object",
    properties: {
      id: { type: "string", format: "uuid" },
      startedAt: { type: "string", format: "date-time" },
      endedAt: { type: "string", format: "date-time", nullable: true },
      remindAt: { type: "string", format: "date-time", description: "24 hours after the start." },
    },
    required: ["id", "startedAt", "endedAt", "remindAt"],
  },
  WeightImportRequest: {
    type: "object",
    properties: {
      content: { type: "string", maxLength: 500_000 },
      unit: { type: "string", enum: ["kg", "lb"] },
      timeZone: { type: "string", maxLength: 64, description: "IANA name, such as Europe/Berlin." },
    },
    required: ["content", "unit", "timeZone"],
    additionalProperties: false,
  },
  WeightImportReport: {
    type: "object",
    properties: {
      ready: { type: "integer", description: "Rows that would be, or were, recorded." },
      alreadyRecorded: { type: "integer" },
      errors: {
        type: "array",
        items: {
          type: "object",
          properties: {
            line: { type: "integer" },
            reason: {
              type: "string",
              enum: [
                "missing_value",
                "invalid_date",
                "future_date",
                "duplicate_date",
                "not_a_number",
                "out_of_range",
              ],
            },
          },
          required: ["line", "reason"],
        },
      },
    },
    required: ["ready", "alreadyRecorded", "errors"],
  },
  RecordedMeasurement: {
    type: "object",
    properties: {
      id: { type: "string", format: "uuid" },
      category: { type: "string", enum: ["bio", "perf"] },
      key: { type: "string" },
      label: { type: "string" },
      unitType: { type: "string", enum: measurementUnitTypes },
      granularity: { type: "string" },
      valueNumber: { type: "number" },
      measuredAt: { type: "string", format: "date-time" },
    },
    required: [
      "id",
      "category",
      "key",
      "label",
      "unitType",
      "granularity",
      "valueNumber",
      "measuredAt",
    ],
  },
  SessionMark: {
    type: "object",
    properties: {
      sessionId: { type: "string", format: "uuid" },
      plannedAt: { type: "string", format: "date-time" },
      cardio: { type: "boolean" },
      bodyAreas: {
        type: "object",
        description: "Completed sets per trained area.",
        additionalProperties: { type: "integer" },
      },
    },
    required: ["sessionId", "plannedAt", "cardio", "bodyAreas"],
  },
};

// ADR-083. The contract test pins it to DISTANCE_PROFILES in exercise.types.ts.
const distanceProfile = nullable({
  type: "string",
  enum: ["route", "pool", "short", "erg"],
  description:
    "Which distance units suit the exercise: route in km or miles, pool and short in metres or yards, erg in metres. Distances are always sent in metres.",
});

// ADR-085. The contract test pins these to the constants in exercise.types.ts.
const exerciseMeasure = {
  type: "string",
  enum: ["distance_duration", "duration", "repetition", "result"],
  description:
    "What a set can hold: distance and time, time, repetitions, or nothing (completed or not). Load suits all but a result.",
};
const vibeCode = {
  type: "string",
  enum: ["strength", "agility", "endurance", "explosivity", "intelligence", "regeneration"],
};
const bodyPart = {
  type: "string",
  enum: ["chest", "back", "shoulders", "arms", "core", "legs", "full_body"],
};
const equipment = {
  type: "string",
  enum: [
    "backpack",
    "balance_gear",
    "band",
    "barbell",
    "bench",
    "bike",
    "boat_or_board",
    "box",
    "cable",
    "cardio_machine",
    "climbing_gear",
    "climbing_wall",
    "dumbbell",
    "foam_roller_or_ball",
    "game_or_puzzle",
    "horse",
    "kettlebell",
    "ladder_or_cones",
    "machine",
    "medicine_ball",
    "parallel_bars",
    "poles",
    "pull_up_bar",
    "rings",
    "skipping_rope",
    "skis_or_skates",
    "sled",
    "sports_gear",
    "strongman_gear",
    "trap_bar",
    "wall_or_obstacle",
    "water_gear",
    "wheelchair",
  ],
};

// ADR-087: how the app shows weights. They are stored in kilograms in any case.
const weightUnitPreferences = {
  bodyWeightUnit: {
    type: "string",
    enum: ["kg", "lb", "st"],
    description: "Follows measurementSystem until it is set; st is stones and pounds.",
  },
  loadUnit: {
    type: "string",
    enum: ["kg", "lb"],
    description: "Lifted weight. Follows measurementSystem until it is set.",
  },
};

/** What a client may send for an exercise and gets back (exercise.controller.ts). */
const exerciseFields = {
  name: { type: "string", minLength: 1, maxLength: 120 },
  measure: exerciseMeasure,
  main_vibe: vibeCode,
  second_vibe: nullable({ ...vibeCode, description: "Counts half; differs from the main one." }),
  main_body_part: nullable(bodyPart),
  auxiliary_body_part: nullable({ ...bodyPart, description: "Differs from the main one." }),
  equipment: { type: "array", maxItems: equipment.enum.length, items: equipment },
  is_public: { type: "boolean" },
  description_en: { type: "string", maxLength: 2000, nullable: true },
  description_de: { type: "string", maxLength: 2000, nullable: true },
  distance_profile: distanceProfile,
};

const paths = {
  "/auth/register/options": {
    get: {
      summary: "Get registration reference options",
      tags: ["Auth"],
      responses: {
        200: jsonContent("#/components/schemas/RegistrationOptions"),
        500: jsonContent("#/components/schemas/ErrorResponse"),
      },
    },
  },
  "/auth/register": {
    post: {
      summary: "Start email-first registration (ADR-039)",
      description:
        "Step 1. Accepts only an address and always answers 202 with the same body. The outcome is delivered by email: a continue link for a new address, a notice for an existing account.",
      tags: ["Auth"],
      requestBody: jsonContent("#/components/schemas/StartRegistrationRequest"),
      responses: {
        202: jsonContent("#/components/schemas/RegistrationStartedResponse"),
        400: jsonContent("#/components/schemas/ErrorResponse"),
        429: jsonContent("#/components/schemas/ErrorResponse"),
      },
    },
  },
  "/auth/register/intent": {
    post: {
      summary: "Look up the address an emailed registration link belongs to",
      tags: ["Auth"],
      requestBody: jsonContent("#/components/schemas/RegistrationIntentRequest"),
      responses: {
        200: jsonContent("#/components/schemas/RegistrationIntentResponse"),
        400: jsonContent("#/components/schemas/ErrorResponse"),
        410: jsonContent("#/components/schemas/ErrorResponse"),
      },
    },
  },
  "/auth/register/complete": {
    post: {
      summary: "Finish registration for the holder of an emailed link",
      description:
        "Step 2. Creates an active, verified account and consumes the link. A taken username is reported because the caller has proved mailbox ownership.",
      tags: ["Auth"],
      requestBody: {
        content: {
          "application/json": {
            schema: { $ref: "#/components/schemas/CompleteRegistrationRequest" },
          },
          "multipart/form-data": {
            schema: {
              type: "object",
              properties: {
                payload: {
                  type: "string",
                  description: "JSON-encoded CompleteRegistrationRequest payload",
                },
                avatar: {
                  type: "string",
                  format: "binary",
                  description: `Optional profile photo: ${imageUploadDescription}`,
                },
              },
              required: ["payload"],
            },
          },
        },
      },
      responses: {
        201: jsonContent("#/components/schemas/RegistrationCompletedResponse"),
        400: jsonContent("#/components/schemas/ErrorResponse"),
        409: jsonContent("#/components/schemas/ErrorResponse"),
        410: jsonContent("#/components/schemas/ErrorResponse"),
        422: jsonContent("#/components/schemas/ErrorResponse"),
      },
    },
  },
  "/auth/login": {
    post: {
      summary: "Login with credentials",
      tags: ["Auth"],
      requestBody: jsonContent("#/components/schemas/LoginRequest"),
      responses: {
        200: jsonContent("#/components/schemas/AuthSuccessResponse"),
        401: jsonContent("#/components/schemas/ErrorResponse"),
      },
    },
  },
  "/auth/refresh": {
    post: {
      summary: "Refresh access token",
      tags: ["Auth"],
      description: "Reads the refresh token from its cookie, so it needs no access token.",
      responses: {
        200: jsonContent("#/components/schemas/AuthSuccessResponse"),
        401: jsonContent("#/components/schemas/ErrorResponse"),
      },
    },
  },
  "/auth/logout": {
    post: {
      summary: "Logout current session",
      description: "Reads the refresh token from its cookie, so it needs no access token.",
      tags: ["Auth"],
      responses: {
        204: { description: "Logged out" },
      },
    },
  },
  "/users/me": {
    get: {
      summary: "Get current user profile",
      tags: ["Users"],
      security: [bearerAuth],
      responses: {
        200: jsonContent("#/components/schemas/UserProfile"),
        401: jsonContent("#/components/schemas/ErrorResponse"),
      },
    },
    patch: {
      summary: "Update profile",
      tags: ["Users"],
      security: [bearerAuth],
      requestBody: jsonContent("#/components/schemas/UpdateProfileRequest"),
      responses: {
        200: jsonContent("#/components/schemas/UserProfile"),
        401: jsonContent("#/components/schemas/ErrorResponse"),
        403: jsonContent("#/components/schemas/ErrorResponse"),
        422: jsonContent("#/components/schemas/ErrorResponse"),
      },
    },
  },
  "/users/me/export": {
    get: {
      summary: "Download all personal data",
      description:
        "A ZIP file, created for this answer and not stored: `user_data.json` with everything FitVibe stores about the user, and the user's images under `media/`. It holds no passwords, codes or tokens. `meta.privacyPolicyUrl` explains purposes, recipients, storage periods and rights. At most twice an hour per user (ADR-076).",
      tags: ["Users"],
      security: [{ bearerAuth: [] }],
      responses: {
        200: {
          description: "The ZIP file.",
          content: { "application/zip": { schema: { type: "string", format: "binary" } } },
        },
        401: {
          description: "Not signed in.",
          ...jsonContent("#/components/schemas/ErrorResponse"),
        },
        429: {
          description: "Downloaded twice within the last hour.",
          ...jsonContent("#/components/schemas/ErrorResponse"),
        },
      },
    },
  },
  "/users/me/date-of-birth": {
    put: {
      summary: "Add a date of birth, once",
      description:
        "For an account without a date of birth (US-24.1). Same rules as registration: an age within the account limits, so never in the future. After it is set, only an admin can correct it. The audit entry records who and when, not the date.",
      tags: ["Users"],
      security: [bearerAuth],
      requestBody: jsonContent("#/components/schemas/SetDateOfBirthRequest"),
      responses: {
        200: jsonContent("#/components/schemas/UserProfile"),
        401: jsonContent("#/components/schemas/ErrorResponse"),
        409: {
          description:
            "`E.USER.DATE_OF_BIRTH_ALREADY_SET`: the account already has a date of birth.",
          ...jsonContent("#/components/schemas/ErrorResponse"),
        },
        422: {
          description: "`E.VALIDATION_ERROR`: not a date, or an age outside the account limits.",
          ...jsonContent("#/components/schemas/ErrorResponse"),
        },
        429: jsonContent("#/components/schemas/ErrorResponse"),
      },
    },
  },
  "/users/me/preferences": {
    get: {
      summary: "Get user preferences",
      tags: ["Users"],
      security: [bearerAuth],
      responses: {
        200: jsonContent("#/components/schemas/UserPreferences"),
        401: jsonContent("#/components/schemas/ErrorResponse"),
      },
    },
    patch: {
      summary: "Update user preferences",
      tags: ["Users"],
      security: [bearerAuth],
      requestBody: jsonContent("#/components/schemas/UpdatePreferencesRequest"),
      responses: {
        200: jsonContent("#/components/schemas/UserPreferences"),
        400: jsonContent("#/components/schemas/ErrorResponse"),
        401: jsonContent("#/components/schemas/ErrorResponse"),
      },
    },
  },
  "/users/me/privacy": {
    get: {
      summary: "Get the current user's privacy settings",
      tags: ["Users"],
      security: [bearerAuth],
      responses: {
        200: jsonContent("#/components/schemas/PrivacySettings"),
        401: jsonContent("#/components/schemas/ErrorResponse"),
      },
    },
    patch: {
      summary: "Update the current user's privacy settings",
      tags: ["Users"],
      security: [bearerAuth],
      requestBody: jsonContent("#/components/schemas/UpdatePrivacySettingsRequest"),
      responses: {
        200: jsonContent("#/components/schemas/PrivacySettings"),
        400: jsonContent("#/components/schemas/ErrorResponse"),
        401: jsonContent("#/components/schemas/ErrorResponse"),
      },
    },
  },
  "/exercises": {
    get: {
      summary: "List exercises",
      description:
        "Global exercises, the caller's own and public ones, by name. Admins see every exercise " +
        "and may narrow the list with `owner_id`.",
      tags: ["Exercises"],
      security: [bearerAuth],
      parameters: [
        queryParameter("q", { type: "string", maxLength: 120 }, "Part of a name or description."),
        queryParameter("measure", exerciseMeasure),
        queryParameter("vibe", vibeCode, "Main or second Vibe; main ones come first."),
        queryParameter("body_part", bodyPart, "Main or auxiliary; main ones come first."),
        queryParameter("equipment", equipment),
        queryParameter("is_public", { type: "boolean" }),
        queryParameter("include_archived", { type: "boolean", default: false }),
        queryParameter(
          "owner_id",
          { type: "string" },
          "Admins only: a user id, or `global` for exercises without an owner.",
        ),
        queryParameter("limit", { type: "integer", minimum: 1, maximum: 100, default: 20 }),
        queryParameter("offset", { type: "integer", minimum: 0, maximum: 10_000, default: 0 }),
      ],
      responses: {
        200: jsonContent("#/components/schemas/ExerciseListResponse"),
        400: jsonContent("#/components/schemas/ErrorResponse"),
      },
    },
    post: {
      summary: "Create exercise",
      tags: ["Exercises"],
      security: [bearerAuth],
      requestBody: jsonContent("#/components/schemas/CreateExerciseRequest"),
      responses: {
        201: jsonContent("#/components/schemas/Exercise"),
        400: jsonContent("#/components/schemas/ErrorResponse"),
        403: jsonContent("#/components/schemas/ErrorResponse"),
        409: jsonContent("#/components/schemas/ErrorResponse"),
      },
    },
  },
  "/exercises/{id}": {
    get: {
      summary: "Read exercise",
      tags: ["Exercises"],
      security: [bearerAuth],
      parameters: [exerciseIdParameter],
      responses: {
        200: jsonContent("#/components/schemas/Exercise"),
        404: jsonContent("#/components/schemas/ErrorResponse"),
      },
    },
    put: {
      summary: "Update exercise",
      description: "The owner, or an admin for any exercise. Changes to global ones are audited.",
      tags: ["Exercises"],
      security: [bearerAuth],
      parameters: [exerciseIdParameter],
      requestBody: jsonContent("#/components/schemas/UpdateExerciseRequest"),
      responses: {
        200: jsonContent("#/components/schemas/Exercise"),
        400: jsonContent("#/components/schemas/ErrorResponse"),
        403: jsonContent("#/components/schemas/ErrorResponse"),
        404: jsonContent("#/components/schemas/ErrorResponse"),
        409: jsonContent("#/components/schemas/ErrorResponse"),
      },
    },
    delete: {
      summary: "Archive exercise",
      tags: ["Exercises"],
      security: [bearerAuth],
      parameters: [exerciseIdParameter],
      responses: {
        204: { description: "Archived" },
        403: jsonContent("#/components/schemas/ErrorResponse"),
        404: jsonContent("#/components/schemas/ErrorResponse"),
      },
    },
  },
  "/sessions": {
    get: {
      summary: "List sessions",
      tags: ["Sessions"],
      security: [bearerAuth],
      parameters: [
        {
          name: "status",
          in: "query",
          schema: { $ref: "#/components/schemas/SessionStatus" },
        },
      ],
      responses: {
        200: jsonContent("#/components/schemas/SessionListResponse"),
      },
    },
    post: {
      summary: "Create session",
      tags: ["Sessions"],
      security: [bearerAuth],
      requestBody: jsonContent("#/components/schemas/SessionCreateRequest"),
      responses: {
        201: jsonContent("#/components/schemas/Session"),
        400: jsonContent("#/components/schemas/ErrorResponse"),
        ...ageRestrictedError,
      },
    },
  },
  "/sessions/{id}": {
    patch: {
      summary: "Update a session (details, schedule, status, exercises)",
      description: [
        "Partial update: only the fields sent change. There is no ETag or If-Match check; the last write wins.",
        "",
        "Scheduling: a session occupies [planned_at, planned_at + planned_duration_min). A change of `planned_at` or `planned_duration_min` that overlaps another active session of the same user is refused with 422 `E.SESSION.SCHEDULE_CONFLICT`, listing the blocking sessions in `error.details.conflictingSessionIds`. Back-to-back sessions do not conflict; canceled sessions occupy no time; a session being canceled is not checked.",
        "",
        "Status: allowed transitions are planned → in_progress | completed | canceled and in_progress → completed | canceled. `started_at` and `completed_at` default to the time of the change. Changing a completed session's plan, schedule, timestamps or exercises is refused here (409 `E.SESSION.REOPEN_REQUIRED`): use `POST /sessions/{id}/correct`, or reopen it first.",
        "",
        "Sending `exercises` replaces the session's exercises and sets.",
      ].join("\n"),
      tags: ["Sessions"],
      security: [bearerAuth],
      parameters: [sessionIdParameter],
      requestBody: jsonContent("#/components/schemas/SessionUpdateRequest"),
      responses: {
        200: {
          description: "The updated session with its exercises.",
          ...jsonContent("#/components/schemas/SessionWithExercises"),
        },
        400: {
          description:
            "Invalid body (`error` is the zod field report), an invalid status transition (`E.SESSION.INVALID_STATUS`) or a plan the user does not own (`E.SESSION.INVALID_PLAN`).",
          content: {
            "application/json": {
              schema: {
                oneOf: [
                  { $ref: "#/components/schemas/ErrorResponse" },
                  { $ref: "#/components/schemas/ValidationErrorResponse" },
                ],
              },
            },
          },
        },
        401: {
          description: "Missing or invalid access token.",
          ...jsonContent("#/components/schemas/ErrorResponse"),
        },
        403: {
          description: `CSRF check failed, or ${ageRestrictedDescription} Sending \`visibility: "private"\` (stop sharing) is always allowed.`,
          ...jsonContent("#/components/schemas/ErrorResponse"),
        },
        404: {
          description: "`E.SESSION.NOT_FOUND`.",
          ...jsonContent("#/components/schemas/ErrorResponse"),
        },
        409: {
          description:
            "`E.SESSION.REOPEN_REQUIRED`: reopen the completed session before correcting it.",
          ...jsonContent("#/components/schemas/ErrorResponse"),
        },
        422: {
          description: "`E.SESSION.SCHEDULE_CONFLICT`: the new time overlaps other sessions.",
          ...jsonContent("#/components/schemas/ScheduleConflictResponse"),
        },
        429: {
          description: "`RATE_LIMITED`; see `Retry-After`.",
          ...jsonContent("#/components/schemas/ErrorResponse"),
        },
      },
    },
  },
  "/sessions/{id}/pause": {
    post: executionOperation(
      "Pause a workout in progress",
      "Starts a pause; pausing again changes nothing. Pauses do not count as active time (ADR-043).",
    ),
  },
  "/sessions/{id}/resume": {
    post: executionOperation(
      "Resume a paused workout",
      "Ends the pause and adds its length to `paused_seconds`; resuming a running workout changes nothing.",
    ),
  },
  "/sessions/{id}/set-timer/restart": {
    post: executionOperation(
      "Restart the timer of the current set",
      "Sets `set_started_at` to now, which also ends a running rest. Recorded sets and the workout's own times don't change (ADR-043).",
    ),
  },
  "/sessions/{id}/sets/{setId}": {
    patch: executionOperation(
      "Record, correct or skip a set",
      "completed stores the performed values (a correction keeps the first recorded_at); skipped clears them. The set's prescription is never changed.",
      {
        parameters: [pathUuid("setId")],
        requestBody: "#/components/schemas/RecordSetRequest",
        extraResponses: {
          422: {
            description: "`E.SESSION.INVALID_SET`: a skipped set cannot have performed values.",
            ...jsonContent("#/components/schemas/ErrorResponse"),
          },
        },
      },
    ),
  },
  "/sessions/{id}/exercises": {
    post: executionOperation(
      "Add an exercise while training",
      "Adds the exercise (source added) with one empty planned set: at the end, or with position now before the exercise that is due. Supports Idempotency-Key.",
      { requestBody: "#/components/schemas/AddExerciseRequest", status: 201 },
    ),
  },
  "/sessions/{id}/exercises/{exerciseId}/sets": {
    post: executionOperation(
      "Add a set while training",
      "Appends a planned set (source added) to the exercise and brings a skipped exercise back. Supports Idempotency-Key.",
      {
        parameters: [pathUuid("exerciseId")],
        requestBody: "#/components/schemas/AddSetRequest",
        status: 201,
      },
    ),
  },
  "/sessions/{id}/exercises/{exerciseId}/skip": {
    post: executionOperation(
      "Skip an exercise",
      "Marks the exercise skipped and its remaining planned sets skipped; recorded sets stay.",
      { parameters: [pathUuid("exerciseId")] },
    ),
  },
  "/sessions/{id}/estimate": {
    get: {
      summary: "Estimate planned session duration and intensity",
      tags: ["Sessions"],
      security: [bearerAuth],
      parameters: [
        {
          name: "id",
          in: "path",
          required: true,
          schema: { type: "string", format: "uuid" },
        },
      ],
      responses: {
        200: jsonContent("#/components/schemas/SessionEstimate"),
        404: jsonContent("#/components/schemas/ErrorResponse"),
      },
    },
  },
  "/sessions/{id}/vibe-changes": {
    get: {
      summary: "Vibe level changes a completed session caused",
      description:
        "Owner only. Lists the active Vibe level changes from completing this session, one per Vibe it trained. Empty until the session is completed and its points are processed. Returns 404 for a missing session and for someone else's.",
      tags: ["Sessions"],
      security: [bearerAuth],
      parameters: [
        {
          name: "id",
          in: "path",
          required: true,
          schema: { type: "string", format: "uuid" },
        },
      ],
      responses: {
        200: jsonContent("#/components/schemas/SessionVibeChanges"),
        404: jsonContent("#/components/schemas/ErrorResponse"),
      },
    },
  },
  "/sessions/{id}/intake": {
    post: {
      summary: "Record water or food energy for a workout",
      description:
        "Owner only (ADR-045). Once the session has started or is completed (409 E.SESSION.INTAKE_NOT_STARTED otherwise); 404 for a missing session and for someone else's. Returns the session's intake.",
      tags: ["Sessions"],
      security: [bearerAuth],
      parameters: [pathUuid("id")],
      requestBody: {
        required: true,
        content: {
          "application/json": { schema: { $ref: "#/components/schemas/SessionIntakeEntryInput" } },
        },
      },
      responses: {
        201: jsonContent("#/components/schemas/SessionIntake"),
        400: jsonContent("#/components/schemas/ErrorResponse"),
        404: jsonContent("#/components/schemas/ErrorResponse"),
        409: jsonContent("#/components/schemas/ErrorResponse"),
      },
    },
  },
  "/sessions/{id}/intake/{entryId}": {
    delete: {
      summary: "Remove an intake entry",
      description: "Owner only. Returns the session's remaining intake.",
      tags: ["Sessions"],
      security: [bearerAuth],
      parameters: [pathUuid("id"), pathUuid("entryId")],
      responses: {
        200: jsonContent("#/components/schemas/SessionIntake"),
        404: jsonContent("#/components/schemas/ErrorResponse"),
      },
    },
  },
  "/sessions/{id}/photo": {
    post: {
      summary: "Add or replace the photo of a completed workout",
      description: `Owner only (ADR-044). The image is scanned for malware, checked to be what it claims, and re-encoded as JPEG without metadata. Replaces an existing photo. Allowed once the session is completed, either outcome (409 E.SESSION.PHOTO_NOT_COMPLETED otherwise); 404 for a missing session and for someone else's.`,
      tags: ["Sessions"],
      security: [bearerAuth],
      parameters: [pathUuid("id")],
      requestBody: {
        required: true,
        content: {
          "multipart/form-data": {
            schema: {
              type: "object",
              properties: {
                photo: { type: "string", format: "binary", description: imageUploadDescription },
              },
              required: ["photo"],
            },
          },
        },
      },
      responses: {
        201: jsonContent("#/components/schemas/SessionPhoto"),
        404: jsonContent("#/components/schemas/ErrorResponse"),
        409: jsonContent("#/components/schemas/ErrorResponse"),
        422: jsonContent("#/components/schemas/ErrorResponse"),
      },
    },
    delete: {
      summary: "Remove the workout photo",
      description:
        "Owner only. Succeeds when there is no photo too; 404 for a missing session and for someone else's.",
      tags: ["Sessions"],
      security: [bearerAuth],
      parameters: [pathUuid("id")],
      responses: {
        204: { description: "Removed, or there was none" },
        404: jsonContent("#/components/schemas/ErrorResponse"),
      },
    },
  },
  "/sessions/{id}/photo/{photoId}": {
    get: {
      summary: "The workout photo's image",
      description:
        "Owner only. Safe to cache: a replaced photo has a new id. 404 for anyone else, a missing session or an old id.",
      tags: ["Sessions"],
      security: [bearerAuth],
      parameters: [pathUuid("id"), pathUuid("photoId")],
      responses: {
        200: {
          description: "The image",
          content: { "image/jpeg": { schema: { type: "string", format: "binary" } } },
        },
        404: jsonContent("#/components/schemas/ErrorResponse"),
      },
    },
  },
  "/sessions/{id}/reopen": {
    post: {
      summary: "Reopen a completed session for correction",
      tags: ["Sessions"],
      security: [bearerAuth],
      parameters: [
        {
          name: "id",
          in: "path",
          required: true,
          schema: { type: "string", format: "uuid" },
        },
      ],
      responses: {
        200: jsonContent("#/components/schemas/Session"),
        404: jsonContent("#/components/schemas/ErrorResponse"),
        409: jsonContent("#/components/schemas/ErrorResponse"),
      },
    },
  },
  "/sessions/{id}/correct": {
    post: {
      ...executionOperation(
        "Correct a completed workout",
        [
          "Send only what changes; it is saved as a whole or not at all. The workout stays completed, so its share, nods, comments and link stay, and its points are recalculated in the background (`points` is null until then) (ADR-073).",
          "",
          "`performed` moves the workout: it lasted `duration_min` plus its pauses, and cannot end in the future. A logged workout, which has no plan of its own, moves in the calendar too.",
          "",
          "Planned sets and exercises cannot be removed: mark their sets as skipped. An exercise of a block keeps one set per round. Added sets and exercises count as done. Supports Idempotency-Key.",
        ].join("\n"),
        { requestBody: "#/components/schemas/CorrectSessionRequest" },
      ),
      responses: {
        200: {
          description: "The whole workout after the correction.",
          ...jsonContent("#/components/schemas/SessionWithExercises"),
        },
        ...executionErrors,
        409: {
          description: "`E.SESSION.NOT_COMPLETED`: the workout is not completed.",
          ...jsonContent("#/components/schemas/ErrorResponse"),
        },
        422: {
          description:
            "`E.SESSION.PLANNED_WORK`: planned work cannot be removed. `E.SESSION.BLOCK_ROUNDS`: no set can be added to an exercise of a block. `E.SESSION.INVALID_SET`: a skipped set has values. `E.SESSION.LOG_IN_FUTURE`: the workout would start in the future.",
          ...jsonContent("#/components/schemas/ErrorResponse"),
        },
      },
    },
  },
  "/workouts": {
    get: {
      summary: "List workouts in the Library",
      description:
        "`mine`: the athlete's own workouts, private and public. `public`: every public workout the athlete may see, their own included. Archived workouts and workouts whose source session was deleted are never listed. Newest first.",
      tags: ["Workouts"],
      security: [bearerAuth],
      parameters: libraryListParameters(["mine", "public", "global"]),
      responses: {
        200: jsonContent("#/components/schemas/WorkoutListResponse"),
        ...workoutValidationError,
        ...workoutErrors,
      },
    },
    post: {
      summary: "Save a session as a workout",
      description:
        "Saves one of the athlete's sessions as a private workout named after the session's title unless `name` is given. Saving a session that already has a workout returns that workout with 200.",
      tags: ["Workouts"],
      security: [bearerAuth],
      requestBody: jsonContent("#/components/schemas/SaveWorkoutRequest"),
      responses: {
        200: {
          description: "The workout already saved from this session.",
          ...jsonContent("#/components/schemas/WorkoutCard"),
        },
        201: {
          description: "The new workout.",
          ...jsonContent("#/components/schemas/WorkoutCard"),
        },
        ...workoutValidationError,
        ...workoutErrors,
        404: {
          description:
            "`E.SESSION.NOT_FOUND`: not one of the athlete's sessions, or a canceled (deleted) one.",
          ...jsonContent("#/components/schemas/ErrorResponse"),
        },
        422: {
          description:
            "`E.WORKOUT.NO_EXERCISES`, or `E.WORKOUT.NAME_REQUIRED` when the session has no usable title and no name was given.",
          ...jsonContent("#/components/schemas/ErrorResponse"),
        },
      },
    },
  },
  "/workouts/{id}": {
    get: {
      summary: "A workout with its planned structure",
      description:
        "Exercises, prescribed sets and blocks. What the owner actually did and the session's notes are never included.",
      tags: ["Workouts"],
      security: [bearerAuth],
      parameters: [workoutIdParameter],
      responses: {
        200: jsonContent("#/components/schemas/WorkoutDetail"),
        ...workoutErrors,
      },
    },
    patch: {
      summary: "Rename or share a workout (owner only)",
      tags: ["Workouts"],
      security: [bearerAuth],
      parameters: [workoutIdParameter],
      requestBody: jsonContent("#/components/schemas/UpdateWorkoutRequest"),
      responses: {
        200: jsonContent("#/components/schemas/WorkoutCard"),
        ...workoutValidationError,
        ...ageRestrictedError,
        ...workoutErrors,
      },
    },
    delete: {
      summary: "Remove a workout from the Library (owner only)",
      description:
        "Archives the workout. Its source session and every session planned from it stay as they are.",
      tags: ["Workouts"],
      security: [bearerAuth],
      parameters: [workoutIdParameter],
      responses: {
        204: { description: "Removed." },
        ...workoutErrors,
        ...workoutInUseError,
      },
    },
  },
  "/workouts/{id}/plan": {
    post: {
      summary: "Plan a workout",
      description:
        "Creates a private planned session for the athlete at `planned_at` with the workout's exercises, prescribed sets and blocks, outside any plan, titled with the workout's name. Another athlete's notes are not copied. A time that overlaps another active session is refused.",
      tags: ["Workouts"],
      security: [bearerAuth],
      parameters: [workoutIdParameter],
      requestBody: jsonContent("#/components/schemas/PlanWorkoutRequest"),
      responses: {
        201: {
          description: "The planned session.",
          ...jsonContent("#/components/schemas/SessionWithExercises"),
        },
        ...workoutValidationError,
        ...workoutErrors,
        422: {
          description: "`E.SESSION.SCHEDULE_CONFLICT`: the time overlaps other sessions.",
          ...jsonContent("#/components/schemas/ScheduleConflictResponse"),
        },
      },
    },
  },
  "/programs": {
    get: {
      summary: "List training programs in the Library",
      description:
        "`mine`: the athlete's own programs, private and public. `public`: every public program the athlete may see, their own included. Archived programs are never listed. Newest first.",
      tags: ["Programs"],
      security: [bearerAuth],
      parameters: libraryListParameters(["mine", "public"]),
      responses: {
        200: jsonContent("#/components/schemas/ProgramListResponse"),
        ...workoutValidationError,
        401: programErrors[401],
        429: programErrors[429],
      },
    },
    post: {
      summary: "Create a training program",
      description:
        "Creates a private program without dates (ADR-081). Every variant ends with its only taper, has as many weeks as its phases, and the same number of sessions in every week. It can use every workout the athlete can see: an own one is used as it is, a public or global one is copied into the program (ADR-086). Supports Idempotency-Key.",
      tags: ["Programs"],
      security: [bearerAuth],
      requestBody: jsonContent("#/components/schemas/CreateProgramRequest"),
      responses: {
        201: {
          description: "The new program.",
          ...jsonContent("#/components/schemas/ProgramDetail"),
        },
        ...workoutValidationError,
        401: programErrors[401],
        ...programVariantErrors,
        429: programErrors[429],
      },
    },
  },
  "/programs/{id}": {
    get: {
      summary: "A training program with every week",
      tags: ["Programs"],
      security: [bearerAuth],
      parameters: [pathUuid("id")],
      responses: {
        200: jsonContent("#/components/schemas/ProgramDetail"),
        ...programErrors,
      },
    },
    patch: {
      summary: "Change or share a training program (owner only)",
      description:
        "Send only what changes. Given variants replace all of them. Plans already started from the program don't change.",
      tags: ["Programs"],
      security: [bearerAuth],
      parameters: [pathUuid("id")],
      requestBody: jsonContent("#/components/schemas/UpdateProgramRequest"),
      responses: {
        200: jsonContent("#/components/schemas/ProgramDetail"),
        ...workoutValidationError,
        ...ageRestrictedError,
        ...programErrors,
        ...programVariantErrors,
      },
    },
    delete: {
      summary: "Archive a training program (owner only)",
      tags: ["Programs"],
      security: [bearerAuth],
      parameters: [pathUuid("id")],
      responses: { 204: { description: "Archived." }, ...programErrors },
    },
  },
  "/programs/{id}/workouts/{workoutId}": {
    get: {
      summary: "The planned structure of a workout in a training program",
      description:
        "Shown to everyone who may see the program, even when the workout itself is private. What the owner actually did and their notes are never included.",
      tags: ["Programs"],
      security: [bearerAuth],
      parameters: [pathUuid("id"), pathUuid("workoutId")],
      responses: {
        200: jsonContent("#/components/schemas/ProgramWorkout"),
        ...programErrors,
        404: {
          description: "`E.PROGRAM.NOT_FOUND`, or `E.WORKOUT.NOT_FOUND`: not in this program.",
          ...jsonContent("#/components/schemas/ErrorResponse"),
        },
      },
    },
  },
  "/share-links": {
    get: {
      summary: "List the athlete's own share links",
      description: "Open links only, newest first (ADR-071).",
      tags: ["Share links"],
      security: [bearerAuth],
      parameters: ownListPageParameters,
      responses: {
        200: jsonContent("#/components/schemas/ShareLinkList"),
        ...workoutValidationError,
        ...socialErrors,
      },
    },
    post: {
      summary: "Create the share link of a completed workout",
      description:
        "Returns the open link with 200 when the workout already has one. A private workout becomes a `link` workout. The link works for signed-in athletes until it is revoked or the workout is made private.",
      tags: ["Share links"],
      security: [bearerAuth],
      requestBody: jsonContent("#/components/schemas/CreateShareLinkRequest"),
      responses: {
        200: {
          description: "The link the workout already has.",
          ...jsonContent("#/components/schemas/ShareLink"),
        },
        201: { description: "The new link.", ...jsonContent("#/components/schemas/ShareLink") },
        ...workoutValidationError,
        ...ageRestrictedError,
        ...socialErrors,
        404: {
          description: "`E.SESSION.NOT_FOUND`: not one of the athlete's sessions.",
          ...jsonContent("#/components/schemas/ErrorResponse"),
        },
        422: {
          description: "`E.SHARE_LINK.SESSION_NOT_COMPLETED`: only finished workouts have links.",
          ...jsonContent("#/components/schemas/ErrorResponse"),
        },
      },
    },
  },
  "/share-links/{id}": {
    delete: {
      summary: "Revoke a share link (owner only)",
      description:
        "Ends the link for good. A workout that was only shared by link is private again.",
      tags: ["Share links"],
      security: [bearerAuth],
      parameters: [pathUuid("id")],
      responses: {
        204: { description: "Revoked." },
        ...workoutValidationError,
        ...socialErrors,
        ...shareLinkNotFound,
      },
    },
  },
  "/share-links/open": {
    get: {
      summary: "Open a share link",
      description:
        "The workout with its planned structure. What the owner actually did and their notes are never included. Opening another athlete's link is recorded in the audit log.",
      tags: ["Share links"],
      security: [bearerAuth],
      parameters: [
        {
          name: "X-Share-Token",
          in: "header",
          required: true,
          schema: { type: "string" },
          description: "The token of the link. Not part of the path, so that no log keeps it.",
        },
      ],
      responses: {
        200: jsonContent("#/components/schemas/SharedWorkout"),
        ...socialErrors,
        ...shareLinkNotFound,
      },
    },
  },
  "/feed/blocks": {
    get: {
      summary: "List the athletes the signed-in athlete has blocked",
      description: "Newest first. Nobody can read another athlete's list or see who blocked them.",
      tags: ["Feed"],
      security: [bearerAuth],
      parameters: ownListPageParameters,
      responses: {
        200: jsonContent("#/components/schemas/BlockedAthleteList"),
        ...socialErrors,
      },
    },
  },
  "/points/vibes": {
    get: {
      summary: "Get the current user's level and lifetime points per Vibe",
      description:
        "Six entries in canonical order (ADR-061). A level starts at 0, has no upper limit and falls while the Vibe rests. Points add up over the athlete's lifetime and never fall.",
      tags: ["Points"],
      security: [bearerAuth],
      responses: {
        200: jsonContent("#/components/schemas/VibeStandings"),
        401: jsonContent("#/components/schemas/ErrorResponse"),
      },
    },
  },
  "/feed/leaderboard": {
    get: {
      summary: "Get a points leaderboard for the current week or month",
      description:
        "Lists active athletes who opted in (`showOnLeaderboard`) and the viewer (ADR-048). `viewer` is the viewer's own place, even beyond the limit; it is null without points in the period.",
      tags: ["Feed"],
      security: [bearerAuth],
      parameters: [
        { name: "scope", in: "query", schema: { type: "string", enum: leaderboardScopes } },
        { name: "period", in: "query", schema: { type: "string", enum: leaderboardPeriods } },
        {
          name: "limit",
          in: "query",
          schema: { type: "integer", minimum: 1, maximum: 100, default: 25 },
        },
      ],
      responses: {
        200: jsonContent("#/components/schemas/Leaderboard"),
        401: jsonContent("#/components/schemas/ErrorResponse"),
      },
    },
  },
  ...measurementPaths("biometrics", "biometric"),
  ...measurementPaths("performance", "performance"),
  ...dailyTrackingPaths,
  "/vibeforms/me": {
    get: {
      summary: "Get the current user's normalized Vibeform",
      tags: ["Vibeforms"],
      security: [bearerAuth],
      responses: {
        200: jsonContent("#/components/schemas/VibeformProfile"),
        401: jsonContent("#/components/schemas/ErrorResponse"),
      },
    },
  },
  "/vibeforms/me/preferences": {
    put: {
      summary: "Update the current user's Vibeform preferences",
      tags: ["Vibeforms"],
      security: [bearerAuth],
      requestBody: jsonContent("#/components/schemas/UpdateVibeformPreferencesRequest"),
      responses: {
        200: jsonContent("#/components/schemas/VibeformPreferences"),
        400: jsonContent("#/components/schemas/ErrorResponse"),
        401: jsonContent("#/components/schemas/ErrorResponse"),
      },
    },
  },
  "/client-errors": {
    post: {
      summary: "Report a browser error (ADR-040)",
      description:
        "Public, CSRF-protected and rate-limited. Reports carry no identity; the server strips query strings, fragments and email addresses before logging.",
      tags: ["System"],
      requestBody: jsonContent("#/components/schemas/ClientErrorReportRequest"),
      responses: {
        204: { description: "Report recorded" },
        400: jsonContent("#/components/schemas/ErrorResponse"),
        403: jsonContent("#/components/schemas/ErrorResponse"),
        429: jsonContent("#/components/schemas/ErrorResponse"),
      },
    },
  },
  "/health": {
    get: {
      summary: "Liveness probe",
      tags: ["System"],
      responses: {
        200: {
          description: "Service healthy",
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: {
                  status: { type: "string", example: "ok" },
                },
              },
            },
          },
        },
      },
    },
  },
  "/metrics": {
    get: {
      summary: "Prometheus metrics",
      description:
        "Only with METRICS_ENABLED. With METRICS_TOKEN set, which production requires, the caller sends it as bearer token.",
      tags: ["System"],
      responses: {
        200: {
          description: "Prometheus exposition format",
          content: {
            "text/plain": {
              schema: { type: "string" },
            },
          },
        },
        401: described("Missing or wrong metrics token.", "ErrorResponse"),
      },
    },
  },
};

/** What a workout planned, as shown to other athletes (Library and share links). */
const plannedStructureProperties = {
  exercises: {
    type: "array",
    items: {
      type: "object",
      properties: {
        order: { type: "integer", minimum: 1 },
        exerciseId: nullable({ type: "string", format: "uuid" }),
        name: nullable({ type: "string" }),
        typeCode: nullable({ type: "string" }),
        blockId: nullable({ type: "string", format: "uuid" }),
        distanceProfile,
        measure: nullable(exerciseMeasure),
        sets: {
          type: "array",
          items: {
            type: "object",
            properties: {
              order: { type: "integer", minimum: 1 },
              planned: plannedSetValuesObject,
            },
            required: ["order", "planned"],
          },
        },
      },
      required: [
        "order",
        "exerciseId",
        "name",
        "typeCode",
        "blockId",
        "distanceProfile",
        "measure",
        "sets",
      ],
    },
  },
  blocks: { type: "array", items: { $ref: "#/components/schemas/SessionBlock" } },
};

const schemas = {
  ErrorResponse: {
    type: "object",
    properties: {
      error: {
        type: "object",
        properties: {
          code: { type: "string", example: "E.AUTH.INVALID_CREDENTIALS" },
          message: { type: "string" },
          details: { type: "object", additionalProperties: true },
          requestId: { type: "string", format: "uuid" },
        },
        required: ["code", "message"],
      },
    },
    required: ["error"],
  },
  MeasurementAttribute: {
    type: "object",
    properties: {
      id: { type: "string", format: "uuid" },
      key: { type: "string" },
      normalizedKey: { type: "string" },
      label: { type: "string" },
      description: { type: ["string", "null"] },
      unitType: { type: "string", enum: measurementUnitTypes },
      granularity: { type: "string", description: "The unit values are recorded in, e.g. cm." },
      minValue: { type: ["number", "null"] },
      maxValue: { type: ["number", "null"] },
      isDefault: { type: "boolean", description: "Shown until the user hides it." },
      derivedFromAId: { type: ["string", "null"], format: "uuid" },
      derivedFromBId: { type: ["string", "null"], format: "uuid" },
      derivedOperator: { type: ["string", "null"], enum: ["ratio", null] },
      createdAt: { type: "string", format: "date-time" },
      updatedAt: { type: "string", format: "date-time" },
    },
    required: [
      "id",
      "key",
      "normalizedKey",
      "label",
      "description",
      "unitType",
      "granularity",
      "minValue",
      "maxValue",
      "isDefault",
      "derivedFromAId",
      "derivedFromBId",
      "derivedOperator",
      "createdAt",
      "updatedAt",
    ],
  },
  ...dailyTrackingSchemas,
  MeasurementValue: {
    type: "object",
    properties: {
      attributeId: { type: "string", format: "uuid" },
      valueNumber: {
        type: "number",
        description: "In the definition's unit, which is metric; clients convert.",
      },
      measuredAt: { type: "string", format: "date-time" },
    },
    required: ["attributeId", "valueNumber", "measuredAt"],
  },
  MeasurementAttributeWithLatestValue: {
    allOf: [
      { $ref: "#/components/schemas/MeasurementAttribute" },
      {
        type: "object",
        properties: {
          latestValue: {
            oneOf: [{ $ref: "#/components/schemas/MeasurementValue" }, { type: "null" }],
          },
          isVisible: { type: "boolean" },
        },
        required: ["latestValue", "isVisible"],
      },
    ],
  },
  MeasurementAttributeList: {
    type: "object",
    properties: {
      attributes: {
        type: "array",
        items: { $ref: "#/components/schemas/MeasurementAttributeWithLatestValue" },
      },
    },
    required: ["attributes"],
  },
  MeasurementAttributeResponse: {
    type: "object",
    properties: { attribute: { $ref: "#/components/schemas/MeasurementAttribute" } },
    required: ["attribute"],
  },
  MeasurementValueList: {
    type: "object",
    properties: {
      values: { type: "array", items: { $ref: "#/components/schemas/MeasurementValue" } },
    },
    required: ["values"],
  },
  MeasurementValueResponse: {
    type: "object",
    properties: { latestValue: { $ref: "#/components/schemas/MeasurementValue" } },
    required: ["latestValue"],
  },
  CreateMeasurementAttributeRequest: {
    type: "object",
    properties: {
      key: { type: "string", minLength: 1, maxLength: 80 },
      label: { type: "string", minLength: 1, maxLength: 120 },
      description: { type: "string", maxLength: 240 },
      unitType: { type: "string", enum: measurementUnitTypes },
      granularity: {
        type: "string",
        minLength: 1,
        maxLength: 32,
        description:
          "The unit of every value. Length: mm, cm, m or km. Weight: g or kg. Volume: ml or l. Free for the other kinds.",
      },
      minValue: { type: "number" },
      maxValue: { type: "number" },
      derivedFromAId: { type: "string", format: "uuid" },
      derivedFromBId: { type: "string", format: "uuid" },
      derivedOperator: {
        type: "string",
        enum: ["ratio"],
        description: "The first source divided by the second. Needs both sources.",
      },
    },
    required: ["label", "unitType", "granularity"],
  },
  AddMeasurementValueRequest: {
    type: "object",
    properties: {
      valueNumber: {
        type: "number",
        description: "In the definition's unit, which is metric; clients convert.",
      },
      measuredAt: {
        type: "string",
        format: "date-time",
        description: "Must not be in the future. Without it the value counts as measured now.",
      },
    },
    required: ["valueNumber"],
  },
  UpdateMeasurementVisibilityRequest: {
    type: "object",
    properties: { isVisible: { type: "boolean" } },
    required: ["isVisible"],
  },
  VibeformPreferences: {
    type: "object",
    properties: {
      templateCode: { type: "string", enum: VIBEFORM_TEMPLATE_CODES },
      templateVersion: { type: "integer", minimum: 1 },
      bodyProfile: {
        type: "string",
        enum: ["shoulder-dominant", "balanced", "hip-dominant"],
      },
      motionEnabled: { type: "boolean" },
      useBodyMeasurements: {
        type: "boolean",
        description: "Let height and weight shape the form. Off by default.",
      },
    },
    required: [
      "templateCode",
      "templateVersion",
      "bodyProfile",
      "motionEnabled",
      "useBodyMeasurements",
    ],
    additionalProperties: false,
  },
  UpdateVibeformPreferencesRequest: {
    type: "object",
    properties: {
      templateCode: { type: "string", enum: VIBEFORM_TEMPLATE_CODES },
      bodyProfile: {
        type: "string",
        enum: ["shoulder-dominant", "balanced", "hip-dominant"],
      },
      motionEnabled: { type: "boolean" },
      useBodyMeasurements: {
        type: "boolean",
        description: "Let height and weight shape the form. Off by default.",
      },
    },
    minProperties: 1,
    additionalProperties: false,
  },
  VibeformMetrics: {
    type: "object",
    properties: {
      intelligence: { type: "number", minimum: 0, maximum: 1 },
      regeneration: { type: "number", minimum: 0, maximum: 1 },
      agility: { type: "number", minimum: 0, maximum: 1 },
      explosivity: { type: "number", minimum: 0, maximum: 1 },
      endurance: { type: "number", minimum: 0, maximum: 1 },
      strength: { type: "number", minimum: 0, maximum: 1 },
      upperBodyLoad: { type: "number", minimum: 0, maximum: 1 },
      lowerBodyLoad: { type: "number", minimum: 0, maximum: 1 },
      bmi: { type: ["number", "null"] },
      heightCm: { type: ["number", "null"] },
    },
    required: [
      "intelligence",
      "regeneration",
      "agility",
      "explosivity",
      "endurance",
      "strength",
      "upperBodyLoad",
      "lowerBodyLoad",
      "bmi",
      "heightCm",
    ],
    additionalProperties: false,
  },
  VibeformProfile: {
    type: "object",
    properties: {
      preferences: { $ref: "#/components/schemas/VibeformPreferences" },
      metrics: { $ref: "#/components/schemas/VibeformMetrics" },
      calculationVersion: { type: "string" },
      calculatedAt: { type: "string", format: "date-time" },
    },
    required: ["preferences", "metrics", "calculationVersion", "calculatedAt"],
    additionalProperties: false,
  },
  AuthSuccessResponse: {
    type: "object",
    properties: {
      accessToken: { type: "string", description: "JWT access token" },
      refreshToken: { type: "string", description: "JWT refresh token" },
      expiresIn: { type: "integer", example: 900 },
    },
    required: ["accessToken", "refreshToken", "expiresIn"],
  },
  RegistrationReferenceOption: {
    type: "object",
    properties: {
      code: { type: "string" },
      description: { type: "string" },
    },
    required: ["code", "description"],
    additionalProperties: false,
  },
  RegistrationOptions: {
    type: "object",
    properties: {
      genders: {
        type: "array",
        items: { $ref: "#/components/schemas/RegistrationReferenceOption" },
      },
      fitnessLevels: {
        type: "array",
        items: { $ref: "#/components/schemas/RegistrationReferenceOption" },
      },
      ages: {
        type: "object",
        description: "Ages with a legal effect, set in the Backoffice (ADR-080)",
        properties: {
          minimumYears: { type: "integer" },
          adultYears: { type: "integer" },
        },
        required: ["minimumYears", "adultYears"],
      },
      weight: {
        type: "object",
        properties: {
          minKg: { type: "number" },
          maxKg: { type: "number" },
        },
        required: ["minKg", "maxKg"],
        additionalProperties: false,
      },
      height: {
        type: "object",
        description: "Absent when the measurement catalogue has no height.",
        properties: {
          minCm: { type: "number" },
          maxCm: { type: "number" },
        },
        required: ["minCm", "maxCm"],
        additionalProperties: false,
      },
    },
    required: ["genders", "fitnessLevels", "weight"],
    additionalProperties: false,
  },
  ClientErrorReportRequest: {
    type: "object",
    properties: {
      kind: { type: "string", enum: ["error", "unhandledrejection", "logger"] },
      message: { type: "string", minLength: 1, maxLength: 1000 },
      stack: { type: "string", maxLength: 4000 },
      source: { type: "string", maxLength: 500 },
      route: { type: "string", pattern: "^/", maxLength: 200 },
    },
    required: ["kind", "message", "route"],
    additionalProperties: false,
  },
  StartRegistrationRequest: {
    type: "object",
    properties: {
      email: { type: "string", format: "email", maxLength: 254 },
      locale: {
        type: "string",
        pattern: "^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})?$",
        description: "UI language of the request; used for the email it sends.",
      },
    },
    required: ["email"],
    additionalProperties: false,
  },
  RegistrationStartedResponse: {
    type: "object",
    properties: { message: { type: "string" } },
    required: ["message"],
    additionalProperties: false,
  },
  RegistrationIntentRequest: {
    type: "object",
    properties: {
      token: { type: "string", minLength: 20, maxLength: 128, pattern: "^[A-Za-z0-9_-]+$" },
    },
    required: ["token"],
    additionalProperties: false,
  },
  RegistrationIntentResponse: {
    type: "object",
    properties: {
      email: { type: "string", format: "email" },
      expiresAt: { type: "string", format: "date-time" },
    },
    required: ["email", "expiresAt"],
    additionalProperties: false,
  },
  RegistrationCompletedResponse: {
    type: "object",
    properties: {
      user: { type: "object", additionalProperties: true },
      passwordWarning: { type: "string", enum: ["PASSWORD_BREACHED", "BREACH_CHECK_UNAVAILABLE"] },
    },
    required: ["user"],
    additionalProperties: false,
  },
  CompleteRegistrationRequest: {
    type: "object",
    properties: {
      token: { type: "string", minLength: 20, maxLength: 128, pattern: "^[A-Za-z0-9_-]+$" },
      alias: {
        type: "string",
        minLength: 3,
        maxLength: 32,
        pattern: "^[a-zA-Z0-9_\\-.]+$",
      },
      username: {
        type: "string",
        minLength: 3,
        maxLength: 32,
        pattern: "^[a-zA-Z0-9_\\-.]+$",
      },
      password: {
        type: "string",
        minLength: 12,
        maxLength: 128,
        allOf: [
          { pattern: "(?=.*[a-z])" },
          { pattern: "(?=.*[A-Z])" },
          { pattern: "(?=.*\\d)" },
          { pattern: "(?=.*[^\\w\\s])" },
        ],
      },
      profile: {
        type: "object",
        properties: {
          display_name: { type: "string", minLength: 1, maxLength: 100 },
          sex: {
            type: "string",
            description: "Opaque reference code validated against the genders catalog.",
          },
          weight_kg: {
            type: "number",
            description: "Validated against the configured weight bio-attribute range.",
          },
          height_cm: {
            type: "number",
            description: "Optional. Validated against the configured height bio-attribute range.",
          },
          measurement_system: { type: "string", enum: ["metric", "imperial"] },
          body_weight_unit: weightUnitPreferences.bodyWeightUnit,
          fitness_level: {
            type: "string",
            description: "Opaque reference code validated against the fitness_levels catalog.",
          },
          date_of_birth: { type: "string", format: "date" },
          age: { type: "integer", minimum: 13, maximum: 120, deprecated: true },
        },
        additionalProperties: false,
      },
      terms_accepted: { type: "boolean" },
    },
    required: ["token", "password", "terms_accepted"],
    additionalProperties: false,
  },
  LoginRequest: {
    type: "object",
    properties: {
      email: { type: "string", minLength: 1, maxLength: 254 },
      password: { type: "string", minLength: 1 },
    },
    required: ["email", "password"],
    additionalProperties: false,
  },
  ForgotPasswordRequest: {
    type: "object",
    properties: {
      email: { type: "string", format: "email" },
    },
    required: ["email"],
  },
  ResetPasswordRequest: {
    type: "object",
    properties: {
      token: { type: "string", minLength: 1 },
      newPassword: {
        type: "string",
        minLength: 12,
        maxLength: 128,
      },
    },
    required: ["token", "newPassword"],
  },
  ResendVerificationRequest: {
    type: "object",
    properties: {
      email: { type: "string", format: "email" },
    },
    required: ["email"],
  },
  Verify2FALoginRequest: {
    type: "object",
    properties: {
      pendingSessionId: { type: "string", format: "uuid" },
      code: {
        type: "string",
        pattern: "^(?:\\d{6}|[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4})$",
      },
    },
    required: ["pendingSessionId", "code"],
  },
  ReportFeedItemRequest: {
    type: "object",
    properties: {
      reason: { type: "string", minLength: 1, maxLength: 200 },
      details: { type: "string", maxLength: 500 },
    },
    required: ["reason"],
  },
  CreateUserRequest: {
    type: "object",
    properties: {
      username: { type: "string", minLength: 3, maxLength: 32 },
      displayName: { type: "string", minLength: 1, maxLength: 120 },
      email: { type: "string", format: "email", maxLength: 254 },
      password: { type: "string", minLength: 12, maxLength: 128 },
      // Keep in sync with users.types.ts ADMIN_CREATABLE_ROLES; OpenAPI contract tests enforce this.
      role: { type: "string", enum: ["athlete", "coach", "support"] },
      locale: { type: "string", maxLength: 10 },
      preferredLang: { type: "string", enum: ["en", "de", "fr", "es", "el"] },
      status: { type: "string", enum: ["pending_verification", "active", "suspended"] },
    },
    required: ["username", "displayName", "email", "password", "role"],
  },
  UserProfile: {
    type: "object",
    properties: {
      id: { type: "string", format: "uuid" },
      email: { type: "string", format: "email" },
      alias: { type: "string" },
      status: {
        type: "string",
        enum: [
          "pending_verification",
          "active",
          "suspended",
          "banned",
          "pending_deletion",
          "deleted",
        ],
      },
      createdAt: { type: "string", format: "date-time" },
      updatedAt: { type: "string", format: "date-time" },
      met_value: { type: ["number", "null"], minimum: 0.1, maximum: 30 },
      seconds_per_rep: { type: ["number", "null"], minimum: 0.1, maximum: 120 },
      profile: {
        type: "object",
        properties: {
          dateOfBirth: {
            type: ["string", "null"],
            format: "date",
            description:
              "Only in the account owner's own responses (`/users/me`); null when the account has none.",
          },
          isAdult: {
            type: "boolean",
            description:
              "Only in the account owner's own responses: whether adults-only features are open to the account today (FR-017). False without a date of birth.",
          },
        },
      },
    },
    required: ["id", "email", "alias", "status", "createdAt"],
  },
  SetDateOfBirthRequest: {
    type: "object",
    properties: {
      date_of_birth: { type: "string", format: "date", example: "2000-01-15" },
    },
    required: ["date_of_birth"],
    additionalProperties: false,
  },
  UserPreferences: {
    type: "object",
    properties: {
      language: { type: "string", enum: ["en", "de", "fr", "es", "el"] },
      measurementSystem: { type: "string", enum: ["metric", "imperial"] },
      ...weightUnitPreferences,
    },
    required: ["language", "measurementSystem", "bodyWeightUnit", "loadUnit"],
    additionalProperties: false,
  },
  UpdateProfileRequest: {
    type: "object",
    properties: {
      username: { type: "string", minLength: 3, maxLength: 32 },
      displayName: { type: "string", minLength: 1, maxLength: 120 },
      bio: { type: "string", maxLength: 500 },
      alias: { type: "string", minLength: 3, maxLength: 32 },
      weight: {
        type: "number",
        exclusiveMinimum: 0,
        description: "Weight in weightUnit; must be within the 20–400 kg equivalent range.",
      },
      weightUnit: { type: "string", enum: ["kg", "lb"] },
      fitnessLevel: { type: "string", enum: ["beginner", "intermediate", "advanced", "elite"] },
      trainingFrequency: {
        type: "string",
        enum: ["rarely", "1_2_per_week", "3_4_per_week", "5_plus_per_week"],
      },
    },
    allOf: [
      {
        if: {
          properties: { weightUnit: { const: "lb" } },
          required: ["weightUnit"],
        },
        then: {
          properties: { weight: { minimum: 44.09, maximum: 881.85 } },
        },
        else: {
          properties: { weight: { minimum: 20, maximum: 400 } },
        },
      },
    ],
    additionalProperties: false,
  },
  UpdatePreferencesRequest: {
    type: "object",
    properties: {
      language: { type: "string", enum: ["en", "de", "fr", "es", "el"] },
      measurementSystem: { type: "string", enum: ["metric", "imperial"] },
      ...weightUnitPreferences,
    },
    additionalProperties: false,
  },
  Exercise: {
    type: "object",
    properties: {
      id: { type: "string", format: "uuid" },
      ...exerciseFields,
      owner_id: {
        type: "string",
        format: "uuid",
        nullable: true,
        description: "Null for a global exercise, which every athlete can use.",
      },
      created_at: { type: "string", format: "date-time" },
      updated_at: { type: "string", format: "date-time" },
      archived_at: { type: "string", format: "date-time", nullable: true },
    },
    required: ["id", ...Object.keys(exerciseFields), "owner_id", "archived_at"],
  },
  CreateExerciseRequest: {
    type: "object",
    properties: {
      ...exerciseFields,
      owner_id: {
        type: "string",
        format: "uuid",
        nullable: true,
        description:
          "Admins only: null (their default) creates a global exercise. " +
          "Everyone else always creates their own.",
      },
    },
    required: ["name", "measure", "main_vibe"],
  },
  UpdateExerciseRequest: {
    type: "object",
    description: "At least one field.",
    properties: exerciseFields,
  },
  ExerciseListResponse: {
    type: "object",
    properties: {
      data: { type: "array", items: { $ref: "#/components/schemas/Exercise" } },
      total: { type: "integer" },
      limit: { type: "integer" },
      offset: { type: "integer" },
    },
    required: ["data", "total", "limit", "offset"],
  },
  SessionStatus: {
    type: "string",
    enum: ["planned", "in_progress", "completed", "canceled"],
  },
  Session: {
    type: "object",
    properties: {
      id: { type: "string", format: "uuid" },
      planId: { type: "string", format: "uuid", nullable: true },
      status: { $ref: "#/components/schemas/SessionStatus" },
      scheduledAt: { type: "string", format: "date-time" },
      completedAt: { type: "string", format: "date-time", nullable: true },
      notes: { type: "string" },
      visibility: { type: "string", enum: ["private", "followers", "public"] },
    },
    required: ["id", "status", "scheduledAt"],
  },
  SessionCreateRequest: {
    type: "object",
    properties: {
      status: {
        type: "string",
        enum: ["planned", "completed"],
        description:
          "completed logs a past workout in one request: started_at = planned_at, completed_at = planned_at + planned_duration_min (not later than now). planned_at must not be in the future (422 E.SESSION.LOG_IN_FUTURE).",
      },
      completion_outcome: {
        ...completionOutcomeSchema,
        description: "Only with status completed; defaults to completed.",
      },
      plan_id: { type: "string", format: "uuid", nullable: true },
      title: { type: "string", minLength: 2, maxLength: 100, nullable: true },
      planned_at: { type: "string", format: "date-time" },
      planned_duration_min: {
        type: "integer",
        minimum: 5,
        maximum: 720,
        description: "Planned length in minutes; defaults to 60.",
      },
      visibility: { type: "string", enum: ["private", "followers", "public", "link"] },
      notes: { ...sessionNote, description: "The plan's instructions." },
      result_note: {
        ...sessionNote,
        description:
          "What the athlete wrote after the workout (ADR-044). Only with status completed (400 E.SESSION.RESULT_NOTE_WITHOUT_RESULT otherwise).",
      },
      calories: sessionCalories,
      intake: {
        type: "array",
        maxItems: intakeLimits.maxEntriesPerLog,
        items: intakeEntryInput,
        description:
          "What was drunk and eaten during a logged workout (ADR-045), recorded at its end. Only with status completed (400 E.SESSION.INTAKE_WITHOUT_RESULT otherwise).",
      },
      recurrence_rule: { type: "string", maxLength: 255, nullable: true },
      exercises: {
        type: "array",
        items: { $ref: "#/components/schemas/SessionExerciseInput" },
      },
      blocks: sessionBlocksInput,
    },
    required: ["planned_at"],
  },
  SessionExerciseInput: {
    type: "object",
    properties: {
      id: { type: "string", format: "uuid" },
      exercise_id: nullable({ type: "string", format: "uuid" }),
      order: { type: "integer", minimum: 1 },
      status: exerciseStatusSchema,
      source: setSourceSchema,
      notes: sessionNote,
      planned: plannedAttributesObject,
      actual: actualAttributesObject,
      sets: {
        type: "array",
        maxItems: 100,
        items: { $ref: "#/components/schemas/SessionSetInput" },
      },
      block_ref: nullable({
        type: "integer",
        minimum: 1,
        description: "The ref of this exercise's block in the same request (ADR-046).",
      }),
    },
    required: ["order"],
    additionalProperties: false,
  },
  SessionBlockInput: {
    type: "object",
    description:
      "An interval or circuit block (ADR-046). ref only links it to its members within this request.",
    properties: { ref: { type: "integer", minimum: 1 }, ...blockValueProperties },
    required: ["ref", "kind", "rounds"],
    additionalProperties: false,
  },
  SessionBlock: {
    type: "object",
    description:
      "An interval or circuit block (ADR-046). Its position is that of its members; each round of a member is one of its sets.",
    properties: { id: { type: "string", format: "uuid" }, ...blockValueProperties },
    required: ["id", "kind", "name", "rounds", "work_sec", "rest_sec", "round_rest_sec"],
  },
  SessionSetInput: {
    type: "object",
    description:
      "Without status, a set with recorded_at is completed and any other set is planned. For compatibility, a planned set whose targets are in the top-level fields has them moved to planned.",
    properties: {
      id: { type: "string", format: "uuid" },
      order: { type: "integer", minimum: 1 },
      status: setStatusSchema,
      source: setSourceSchema,
      planned: plannedSetValuesObject,
      reps: nullable({ type: "integer", minimum: 0 }),
      weight_kg: nullable({ type: "number", minimum: 0 }),
      distance_m: nullable({ type: "number", minimum: 0 }),
      duration_sec: nullable({ type: "integer", minimum: 0 }),
      rpe: nullable({ type: "integer", minimum: 1, maximum: 10 }),
      rest_sec: nullable({ type: "integer", minimum: 0 }),
      heart_rate_bpm: heartRateBpm,
      work_sec: workSec,
      extras: { type: "object", additionalProperties: true },
      recorded_at: nullable({ type: "string", format: "date-time" }),
      notes: setNote,
    },
    required: ["order"],
    additionalProperties: false,
  },
  RecordSetRequest: {
    type: "object",
    properties: {
      status: { type: "string", enum: ["completed", "skipped"] },
      reps: nullable({ type: "integer", minimum: 0 }),
      weight_kg: nullable({ type: "number", minimum: 0 }),
      distance_m: nullable({ type: "number", minimum: 0 }),
      duration_sec: nullable({ type: "integer", minimum: 0 }),
      rpe: nullable({ type: "integer", minimum: 1, maximum: 10 }),
      rest_sec: nullable({ type: "integer", minimum: 0 }),
      heart_rate_bpm: heartRateBpm,
      notes: setNote,
      at_work_end: {
        type: "boolean",
        description:
          "The due set's timed round ran out: record it as of the end of its work time (`set_started_at` plus the block's `work_sec`), so the next round is on time after the page was in the background (ADR-069). Without effect on any other set, or while paused.",
      },
    },
    required: ["status"],
    additionalProperties: false,
  },
  CorrectSessionRequest: {
    type: "object",
    minProperties: 1,
    properties: {
      performed: {
        type: "object",
        properties: {
          started_at: { type: "string", format: "date-time" },
          duration_min: { type: "integer", ...sessionDurationLimits },
        },
        required: ["started_at", "duration_min"],
        additionalProperties: false,
      },
      sets: {
        type: "array",
        maxItems: sessionSizeLimits.sets,
        items: {
          type: "object",
          properties: {
            id: { type: "string", format: "uuid" },
            status: { type: "string", enum: ["completed", "skipped"] },
            ...correctedSetValues,
          },
          required: ["id", "status"],
          additionalProperties: false,
        },
      },
      added_sets: {
        type: "array",
        maxItems: sessionSizeLimits.setsPerExercise,
        items: {
          type: "object",
          properties: {
            exercise_row_id: { type: "string", format: "uuid" },
            ...correctedSetValues,
          },
          required: ["exercise_row_id"],
          additionalProperties: false,
        },
      },
      added_exercises: {
        type: "array",
        maxItems: sessionSizeLimits.exercises,
        items: {
          type: "object",
          properties: {
            exercise_id: { type: "string", format: "uuid" },
            sets: {
              type: "array",
              maxItems: sessionSizeLimits.setsPerExercise,
              items: {
                type: "object",
                properties: correctedSetValues,
                additionalProperties: false,
              },
            },
          },
          required: ["exercise_id", "sets"],
          additionalProperties: false,
        },
      },
      removed_set_ids: correctedIds,
      removed_exercise_row_ids: correctedIds,
    },
    additionalProperties: false,
  },
  AddSetRequest: {
    type: "object",
    properties: { planned: plannedSetValuesObject },
    additionalProperties: false,
  },
  AddExerciseRequest: {
    type: "object",
    properties: {
      exercise_id: { type: "string", format: "uuid" },
      position: { type: "string", enum: ["now", "end"], default: "end" },
    },
    required: ["exercise_id"],
    additionalProperties: false,
  },
  SessionUpdateRequest: {
    type: "object",
    properties: {
      plan_id: nullable({ type: "string", format: "uuid" }),
      title: nullable({ type: "string", minLength: 2, maxLength: 100 }),
      planned_at: { type: "string", format: "date-time" },
      planned_duration_min: {
        type: "integer",
        minimum: 5,
        maximum: 720,
        description: "Planned length in minutes.",
      },
      status: { type: "string", enum: ["planned", "in_progress", "completed", "canceled"] },
      completion_outcome: {
        ...completionOutcomeSchema,
        description:
          "Only when the session transitions to completed; defaults to completed (400 E.SESSION.OUTCOME_WITHOUT_COMPLETION otherwise).",
      },
      visibility: { type: "string", enum: ["private", "followers", "public", "link"] },
      notes: sessionNote,
      result_note: {
        ...sessionNote,
        description:
          "What the athlete wrote after the workout (ADR-044). Only when the session is, or becomes, completed (400 E.SESSION.RESULT_NOTE_WITHOUT_RESULT otherwise). Editable on a completed session.",
      },
      recurrence_rule: nullable({ type: "string", maxLength: 255 }),
      started_at: { type: "string", format: "date-time" },
      completed_at: { type: "string", format: "date-time" },
      calories: sessionCalories,
      exercises: {
        type: "array",
        maxItems: 50,
        description: "Replaces all exercises and sets of the session.",
        items: { $ref: "#/components/schemas/SessionExerciseInput" },
      },
      blocks: {
        ...sessionBlocksInput,
        description: `${sessionBlocksInput.description} Replaced together with exercises; only accepted with exercises (400 E.SESSION.BLOCKS_WITHOUT_EXERCISES).`,
      },
    },
    additionalProperties: false,
  },
  SessionWithExercises: {
    type: "object",
    properties: {
      id: { type: "string", format: "uuid" },
      owner_id: { type: "string", format: "uuid" },
      plan_id: nullable({ type: "string", format: "uuid" }),
      title: nullable({ type: "string" }),
      planned_at: { type: "string", format: "date-time" },
      planned_duration_min: { type: "integer", minimum: 5, maximum: 720 },
      status: { $ref: "#/components/schemas/SessionStatus" },
      visibility: { type: "string", enum: ["private", "followers", "public", "link"] },
      notes: nullable({ type: "string", description: "The plan's instructions." }),
      result_note: nullable({
        type: "string",
        description: "What the athlete wrote after the workout (ADR-044).",
      }),
      photo: nullable({
        allOf: [{ $ref: "#/components/schemas/SessionPhoto" }],
        description: "The workout photo; only the owner receives it (null for anyone else).",
      }),
      intake: nullable({
        allOf: [{ $ref: "#/components/schemas/SessionIntake" }],
        description:
          "Water and food energy (ADR-045); only the owner receives it (null for anyone else).",
      }),
      recurrence_rule: nullable({ type: "string" }),
      source_session_id: nullable({
        type: "string",
        format: "uuid",
        description: "The shared workout this one was copied from (US-3.6); null otherwise.",
      }),
      template_id: nullable({
        type: "string",
        format: "uuid",
        description: "The Library workout this session was planned from (ADR-052); null otherwise.",
      }),
      saved_workout: nullable({
        type: "object",
        description:
          "On the owner's reads, the active Library workout saved from this session (ADR-052); null when there is none or for anyone else.",
        properties: {
          id: { type: "string", format: "uuid" },
          name: { type: "string" },
        },
        required: ["id", "name"],
      }),
      started_at: nullable({ type: "string", format: "date-time" }),
      completed_at: nullable({ type: "string", format: "date-time" }),
      completion_outcome: nullable(completionOutcomeSchema),
      paused_at: nullable({
        type: "string",
        format: "date-time",
        description: "Start of the current pause; null while running.",
      }),
      paused_seconds: {
        type: "integer",
        minimum: 0,
        description:
          "Total length of finished pauses. Active time = elapsed − paused_seconds − open pause.",
      },
      set_started_at: nullable({
        type: "string",
        format: "date-time",
        description:
          "When the set to do now started; in the future while the rest before it runs. A pause moves it.",
      }),
      calories: nullable({
        type: "integer",
        description: "Energy used, in kilocalories; only the owner receives it.",
      }),
      points: nullable({ type: "integer", description: "Server-awarded points once completed." }),
      gamification_rebuild_required: { type: "boolean" },
      deleted_at: nullable({ type: "string", format: "date-time" }),
      created_at: { type: "string", format: "date-time" },
      updated_at: { type: "string", format: "date-time" },
      blocks: {
        type: "array",
        description: "Interval and circuit blocks, in the order of their first member (ADR-046).",
        items: { $ref: "#/components/schemas/SessionBlock" },
      },
      exercises: {
        type: "array",
        items: {
          type: "object",
          properties: {
            id: { type: "string", format: "uuid" },
            session_id: { type: "string", format: "uuid" },
            exercise_id: nullable({ type: "string", format: "uuid" }),
            exercise_name: nullable({
              type: "string",
              description: "Name snapshot at planning time.",
            }),
            distance_profile: distanceProfile,
            measure: nullable(exerciseMeasure),
            order_index: { type: "integer", minimum: 1 },
            block_id: nullable({
              type: "string",
              format: "uuid",
              description: "The block this exercise belongs to (ADR-046).",
            }),
            status: exerciseStatusSchema,
            source: setSourceSchema,
            notes: nullable({ type: "string" }),
            planned: plannedAttributesObject,
            actual: actualAttributesObject,
            sets: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  id: { type: "string", format: "uuid" },
                  order_index: { type: "integer", minimum: 1 },
                  status: setStatusSchema,
                  source: setSourceSchema,
                  planned: plannedSetValuesObject,
                  reps: nullable({ type: "integer" }),
                  weight_kg: nullable({ type: "number" }),
                  distance_m: nullable({ type: "number" }),
                  duration_sec: nullable({ type: "integer" }),
                  rpe: nullable({ type: "integer" }),
                  rest_sec: nullable({ type: "integer" }),
                  heart_rate_bpm: heartRateBpm,
                  work_sec: workSec,
                  extras: { type: "object", additionalProperties: true },
                  recorded_at: nullable({ type: "string", format: "date-time" }),
                  notes: nullable({ type: "string" }),
                },
                required: ["id", "order_index", "status", "source"],
              },
            },
          },
          required: ["id", "session_id", "order_index", "status", "source", "sets"],
        },
      },
    },
    required: [
      "id",
      "owner_id",
      "planned_at",
      "planned_duration_min",
      "status",
      "visibility",
      "exercises",
    ],
  },
  SaveWorkoutRequest: {
    type: "object",
    properties: {
      session_id: { type: "string", format: "uuid" },
      name: { type: "string", ...workoutNameLimits },
    },
    required: ["session_id"],
    additionalProperties: false,
  },
  UpdateWorkoutRequest: {
    type: "object",
    description: "At least one of name and visibility.",
    properties: {
      name: { type: "string", ...workoutNameLimits },
      visibility: { type: "string", enum: ["private", "public"] },
    },
    additionalProperties: false,
  },
  PlanWorkoutRequest: {
    type: "object",
    properties: {
      planned_at: { type: "string", format: "date-time" },
    },
    required: ["planned_at"],
    additionalProperties: false,
  },
  WorkoutCard: {
    type: "object",
    properties: {
      id: { type: "string", format: "uuid" },
      name: { type: "string", ...workoutNameLimits },
      visibility: { type: "string", enum: ["private", "public"] },
      owner: nullable({
        type: "object",
        description: "Null for a global workout (ADR-086).",
        properties: {
          id: { type: "string", format: "uuid" },
          username: { type: "string" },
          displayName: { type: "string" },
        },
        required: ["id", "username", "displayName"],
      }),
      description: nullable({
        type: "string",
        description: "What a global workout is about; athletes' own ones have none.",
      }),
      isOwner: { type: "boolean" },
      plannedDurationMin: { type: "integer", minimum: 5, maximum: 720 },
      exerciseCount: { type: "integer", minimum: 1 },
      typeCodes: {
        type: "array",
        items: { type: "string" },
        description: "The main Vibes of its exercises.",
      },
      createdAt: { type: "string", format: "date-time" },
      updatedAt: { type: "string", format: "date-time" },
    },
    required: [
      "id",
      "name",
      "visibility",
      "owner",
      "description",
      "isOwner",
      "plannedDurationMin",
      "exerciseCount",
      "typeCodes",
      "createdAt",
      "updatedAt",
    ],
  },
  WorkoutDetail: {
    allOf: [
      { $ref: "#/components/schemas/WorkoutCard" },
      {
        type: "object",
        properties: {
          ...plannedStructureProperties,
        },
        required: ["exercises", "blocks"],
      },
    ],
  },
  ProgramVariantInput: {
    type: "object",
    properties: {
      name: { type: "string", ...workoutNameLimits },
      sessions_per_week: { type: "integer", ...programLimits.sessionsPerWeek },
      phases: { type: "array", minItems: 1, items: programPhase },
      weeks: {
        type: "array",
        description: "One entry per week, in order.",
        minItems: programLimits.weeks.minimum,
        maxItems: programLimits.weeks.maximum,
        items: {
          type: "object",
          properties: {
            sessions: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  workout_id: { type: "string", format: "uuid" },
                  load_factor: { type: "number", ...programLimits.loadFactor },
                },
                required: ["workout_id", "load_factor"],
                additionalProperties: false,
              },
            },
          },
          required: ["sessions"],
          additionalProperties: false,
        },
      },
    },
    required: ["name", "sessions_per_week", "phases", "weeks"],
    additionalProperties: false,
  },
  CreateProgramRequest: {
    type: "object",
    properties: {
      name: { type: "string", ...workoutNameLimits },
      description: nullable({ type: "string", maxLength: programLimits.descriptionMaxLength }),
      type: { type: "string", enum: programTypes },
      variants: {
        type: "array",
        ...programLimits.variants,
        items: { $ref: "#/components/schemas/ProgramVariantInput" },
      },
    },
    required: ["name", "type", "variants"],
    additionalProperties: false,
  },
  UpdateProgramRequest: {
    type: "object",
    description: "At least one property.",
    minProperties: 1,
    properties: {
      name: { type: "string", ...workoutNameLimits },
      description: nullable({ type: "string", maxLength: programLimits.descriptionMaxLength }),
      visibility: { type: "string", enum: ["private", "public"] },
      variants: {
        type: "array",
        ...programLimits.variants,
        items: { $ref: "#/components/schemas/ProgramVariantInput" },
      },
    },
    additionalProperties: false,
  },
  ProgramVariantSummary: {
    type: "object",
    properties: {
      id: { type: "string", format: "uuid" },
      name: { type: "string", ...workoutNameLimits },
      weekCount: { type: "integer", ...programLimits.weeks },
      sessionsPerWeek: { type: "integer", ...programLimits.sessionsPerWeek },
    },
    required: ["id", "name", "weekCount", "sessionsPerWeek"],
  },
  ProgramCard: {
    type: "object",
    properties: {
      id: { type: "string", format: "uuid" },
      name: { type: "string", ...workoutNameLimits },
      description: nullable({ type: "string" }),
      type: { type: "string", enum: programTypes },
      visibility: { type: "string", enum: ["private", "public"] },
      owner: {
        type: "object",
        properties: {
          id: { type: "string", format: "uuid" },
          username: { type: "string" },
          displayName: { type: "string" },
        },
        required: ["id", "username", "displayName"],
      },
      isOwner: { type: "boolean" },
      variants: {
        type: "array",
        items: { $ref: "#/components/schemas/ProgramVariantSummary" },
      },
      createdAt: { type: "string", format: "date-time" },
      updatedAt: { type: "string", format: "date-time" },
    },
    required: [
      "id",
      "name",
      "description",
      "type",
      "visibility",
      "owner",
      "isOwner",
      "variants",
      "createdAt",
      "updatedAt",
    ],
  },
  ProgramVariant: {
    allOf: [
      { $ref: "#/components/schemas/ProgramVariantSummary" },
      {
        type: "object",
        properties: {
          phases: { type: "array", items: programPhase },
          weeks: {
            type: "array",
            items: {
              type: "object",
              properties: {
                week: { type: "integer", ...programLimits.weeks },
                sessions: {
                  type: "array",
                  items: {
                    type: "object",
                    properties: {
                      workoutId: { type: "string", format: "uuid" },
                      loadFactor: { type: "number", ...programLimits.loadFactor },
                    },
                    required: ["workoutId", "loadFactor"],
                  },
                },
              },
              required: ["week", "sessions"],
            },
          },
        },
        required: ["phases", "weeks"],
      },
    ],
  },
  ProgramDetail: {
    allOf: [
      { $ref: "#/components/schemas/ProgramCard" },
      {
        type: "object",
        properties: {
          variants: { type: "array", items: { $ref: "#/components/schemas/ProgramVariant" } },
          workouts: {
            type: "array",
            items: {
              type: "object",
              properties: {
                id: { type: "string", format: "uuid" },
                name: { type: "string", ...workoutNameLimits },
                plannedDurationMin: { type: "integer" },
                creatorName: nullable({
                  type: "string",
                  description:
                    "Who made a copied workout; null for the owner's own and for global ones.",
                }),
              },
              required: ["id", "name", "plannedDurationMin", "creatorName"],
            },
          },
        },
        required: ["variants", "workouts"],
      },
    ],
  },
  ProgramWorkout: {
    type: "object",
    properties: {
      id: { type: "string", format: "uuid" },
      name: { type: "string", ...workoutNameLimits },
      plannedDurationMin: { type: "integer" },
      ...plannedStructureProperties,
    },
    required: ["id", "name", "plannedDurationMin", "exercises", "blocks"],
  },
  ProgramListResponse: {
    type: "object",
    properties: {
      data: { type: "array", items: { $ref: "#/components/schemas/ProgramCard" } },
      total: { type: "integer", minimum: 0 },
      limit: { type: "integer", minimum: 1, maximum: workoutListLimits.maxLimit },
      offset: { type: "integer", minimum: 0 },
    },
    required: ["data", "total", "limit", "offset"],
  },
  CreateShareLinkRequest: {
    type: "object",
    properties: { session_id: { type: "string", format: "uuid" } },
    required: ["session_id"],
    additionalProperties: false,
  },
  ShareLink: {
    type: "object",
    properties: {
      id: { type: "string", format: "uuid" },
      token: { type: "string", description: "The secret part of the link." },
      createdAt: { type: "string", format: "date-time" },
      session: {
        type: "object",
        properties: {
          id: { type: "string", format: "uuid" },
          title: nullable({ type: "string" }),
          completedAt: nullable({ type: "string", format: "date-time" }),
        },
        required: ["id", "title", "completedAt"],
      },
    },
    required: ["id", "token", "createdAt", "session"],
  },
  ShareLinkList: {
    type: "object",
    properties: {
      data: { type: "array", items: { $ref: "#/components/schemas/ShareLink" } },
      ...ownListPageProperties,
    },
    required: ["data", "total", "limit", "offset"],
  },
  SharedWorkout: {
    type: "object",
    properties: {
      title: nullable({ type: "string" }),
      completedAt: nullable({ type: "string", format: "date-time" }),
      owner: {
        type: "object",
        properties: { username: { type: "string" }, displayName: { type: "string" } },
        required: ["username", "displayName"],
      },
      isOwner: { type: "boolean" },
      ...plannedStructureProperties,
    },
    required: ["title", "completedAt", "owner", "isOwner", "exercises", "blocks"],
  },
  BlockedAthleteList: {
    type: "object",
    properties: {
      blocked: {
        type: "array",
        items: {
          type: "object",
          properties: {
            id: { type: "string", format: "uuid" },
            username: { type: "string" },
            displayName: { type: "string" },
            blockedAt: { type: "string", format: "date-time" },
          },
          required: ["id", "username", "displayName", "blockedAt"],
        },
      },
      ...ownListPageProperties,
    },
    required: ["blocked", "total", "limit", "offset"],
  },
  WorkoutListResponse: {
    type: "object",
    properties: {
      data: { type: "array", items: { $ref: "#/components/schemas/WorkoutCard" } },
      total: { type: "integer", minimum: 0 },
      limit: { type: "integer", minimum: 1, maximum: workoutListLimits.maxLimit },
      offset: { type: "integer", minimum: 0 },
    },
    required: ["data", "total", "limit", "offset"],
  },
  ScheduleConflictResponse: {
    type: "object",
    properties: {
      error: {
        type: "object",
        properties: {
          code: { type: "string", enum: ["E.SESSION.SCHEDULE_CONFLICT"] },
          message: { type: "string" },
          details: {
            type: "object",
            properties: {
              conflictingSessionIds: {
                type: "array",
                minItems: 1,
                items: { type: "string", format: "uuid" },
                description: "Active sessions whose planned time overlaps the requested one.",
              },
            },
            required: ["conflictingSessionIds"],
          },
          requestId: { type: "string" },
        },
        required: ["code", "message", "details"],
      },
    },
    required: ["error"],
  },
  ValidationErrorResponse: {
    type: "object",
    description: "Request body rejected by schema validation (zod `flatten()` output).",
    properties: {
      error: {
        type: "object",
        properties: {
          formErrors: { type: "array", items: { type: "string" } },
          fieldErrors: {
            type: "object",
            additionalProperties: { type: "array", items: { type: "string" } },
          },
        },
        required: ["formErrors", "fieldErrors"],
      },
    },
    required: ["error"],
  },
  SessionListResponse: {
    type: "object",
    properties: {
      data: {
        type: "array",
        items: { $ref: "#/components/schemas/Session" },
      },
      meta: {
        type: "object",
        properties: {
          page: { type: "integer" },
          limit: { type: "integer" },
          total: { type: "integer" },
        },
      },
    },
    required: ["data", "meta"],
  },
  SessionIntake: {
    type: "object",
    description: "What the athlete drank and ate during a workout (ADR-045).",
    properties: {
      entries: {
        type: "array",
        items: {
          type: "object",
          properties: {
            id: { type: "string", format: "uuid" },
            kind: { type: "string", enum: ["water", "energy"] },
            amount: { type: "integer", minimum: 1 },
            recorded_at: { type: "string", format: "date-time" },
          },
          required: ["id", "kind", "amount", "recorded_at"],
        },
      },
      totals: {
        type: "object",
        properties: {
          water_ml: { type: "integer", minimum: 0 },
          energy_kcal: { type: "integer", minimum: 0 },
        },
        required: ["water_ml", "energy_kcal"],
      },
    },
    required: ["entries", "totals"],
  },
  SessionIntakeEntryInput: intakeEntryInput,
  ProgressPhoto: {
    type: "object",
    description: "A progress photo (ADR-071); only its owner can see it.",
    properties: {
      id: { type: "string", format: "uuid" },
      fileUrl: { type: "string" },
      takenOn: { type: "string", format: "date" },
      createdAt: { type: "string", format: "date-time" },
    },
    required: ["id", "fileUrl", "takenOn", "createdAt"],
  },
  SessionPhoto: {
    type: "object",
    description: "A workout photo (ADR-044). A replaced photo has a new id and url.",
    properties: {
      id: { type: "string", format: "uuid" },
      url: { type: "string", description: "Owner-only GET path of the image." },
      mime_type: { type: "string", enum: ["image/jpeg"] },
      bytes: { type: "integer", minimum: 0 },
      uploaded_at: { type: "string", format: "date-time" },
    },
    required: ["id", "url", "mime_type", "bytes", "uploaded_at"],
  },
  VibeStandings: {
    type: "object",
    properties: {
      calculated_at: { type: "string", format: "date-time" },
      vibes: {
        type: "array",
        items: {
          type: "object",
          properties: {
            vibe: { type: "string", enum: vibeCodes },
            level: { type: "number", minimum: 0 },
            points: { type: "number", minimum: 0 },
            last_trained_at: { type: ["string", "null"], format: "date-time" },
          },
          required: ["vibe", "level", "points", "last_trained_at"],
        },
      },
    },
    required: ["calculated_at", "vibes"],
  },
  LeaderboardEntry: {
    type: "object",
    properties: {
      rank: { type: "integer", minimum: 1 },
      user: {
        type: "object",
        properties: {
          id: { type: "string", format: "uuid" },
          username: { type: "string" },
          displayName: { type: "string" },
        },
        required: ["id", "username", "displayName"],
      },
      points: { type: "number" },
      badges: { type: "integer" },
    },
    required: ["rank", "user", "points", "badges"],
  },
  Leaderboard: {
    type: "object",
    properties: {
      scope: { type: "string", enum: leaderboardScopes },
      period: { type: "string", enum: leaderboardPeriods },
      leaderboard: { type: "array", items: { $ref: "#/components/schemas/LeaderboardEntry" } },
      viewer: { anyOf: [{ $ref: "#/components/schemas/LeaderboardEntry" }, { type: "null" }] },
    },
    required: ["scope", "period", "leaderboard", "viewer"],
  },
  PrivacySettings: {
    type: "object",
    properties: privacySettingProperties,
    required: Object.keys(privacySettingProperties),
  },
  UpdatePrivacySettingsRequest: {
    type: "object",
    properties: privacySettingProperties,
    minProperties: 1,
  },
  SessionVibeChanges: {
    type: "object",
    properties: {
      session_id: { type: "string", format: "uuid" },
      changes: {
        type: "array",
        items: {
          type: "object",
          properties: {
            domain_code: {
              type: "string",
              enum: vibeCodes,
            },
            previous_level: { type: "number" },
            new_level: { type: "number" },
            change: { type: "number" },
            points: { type: "number" },
          },
          required: ["domain_code", "previous_level", "new_level", "change"],
          additionalProperties: false,
        },
      },
    },
    required: ["session_id", "changes"],
    additionalProperties: false,
  },
  SessionEstimate: {
    type: "object",
    properties: {
      activeDurationSec: { type: ["integer", "null"], minimum: 0 },
      restDurationSec: { type: "integer", minimum: 0 },
      minimumTotalDurationSec: { type: ["integer", "null"], minimum: 0 },
      complete: { type: "boolean" },
      missingInputs: { type: "array", items: { type: "string" } },
    },
    required: [
      "activeDurationSec",
      "restDurationSec",
      "minimumTotalDurationSec",
      "complete",
      "missingInputs",
    ],
    additionalProperties: false,
  },
};

const spec = {
  openapi: "3.1.0",
  info,
  servers: [
    { url: "https://api.fitvibe.app/api/v1", description: "Production" },
    { url: "https://staging.fitvibe.app/api/v1", description: "Staging" },
    { url: "http://localhost:4100/api/v1", description: "Local" },
  ],
  tags: [
    { name: "Auth", description: "Authentication & session management" },
    { name: "Users", description: "User and profile endpoints" },
    { name: "Exercises", description: "Exercise catalog endpoints" },
    { name: "Sessions", description: "Planning and workout sessions" },
    { name: "Workouts", description: "Reusable workouts in the Library (ADR-052)" },
    { name: "Programs", description: "Training programs without dates (ADR-081)" },
    { name: "Daily tracking", description: "Journal, fasting and calendar data (FR-018)" },
    { name: "Measurements", description: "Body and performance measurements (E21)" },
    { name: "Vibeforms", description: "Personalized Vibeform profiles and preferences" },
    { name: "Plans", description: "Training plans" },
    { name: "Progress", description: "Training totals, records and exports" },
    { name: "Points", description: "Points, Vibe levels and badges" },
    { name: "Feed", description: "Shared workouts, nods, comments, follows and blocks" },
    { name: "Share links", description: "Links to a single workout (ADR-071)" },
    { name: "Contact", description: "Messages to the operators" },
    { name: "Consent", description: "Cookie choice" },
    { name: "Translations", description: "Texts of the apps" },
    { name: "Legal", description: "Terms, privacy policy and cookie policy" },
    { name: "Administration", description: "Backoffice: users, reports and audit log" },
    { name: "System", description: "Operational endpoints" },
  ],
  paths: withShortFormRoutes(paths),
  components: {
    securitySchemes: {
      bearerAuth: {
        type: "http",
        scheme: "bearer",
        bearerFormat: "JWT",
      },
    },
    schemas,
  },
};

function writeSpec() {
  // The contract test writes to a temporary folder to compare it with the committed file.
  const outputDir = process.env.OPENAPI_OUTPUT_DIR ?? resolve(process.cwd(), "openapi");
  mkdirSync(outputDir, { recursive: true });
  const outputPath = resolve(outputDir, "openapi.json");
  writeFileSync(outputPath, JSON.stringify(spec, null, 2));
  console.log(`OpenAPI specification written to ${outputPath}`);
}

writeSpec();
