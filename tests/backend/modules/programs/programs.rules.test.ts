import { assertValidVariants } from "../../../../apps/backend/src/modules/programs/programs.rules.js";
import {
  PROGRAM_LIMITS,
  type ProgramVariantInput,
} from "../../../../apps/backend/src/modules/programs/programs.schemas.js";
import { programVariant } from "../../test-helpers/programs.js";

const WORKOUT = "11111111-1111-4111-8111-111111111111";
const variant = (overrides: Partial<ProgramVariantInput> = {}) => ({
  ...programVariant(WORKOUT),
  ...overrides,
});

/** A variant whose number of weeks and sessions is consistent. */
const sized = (buildUpWeeks: number, sessionsPerWeek = 1) =>
  programVariant(WORKOUT, { buildUpWeeks, sessionsPerWeek });

describe("training rules of a program variant (US-4.7-AC01)", () => {
  it("accepts the shortest and the longest variant", () => {
    const longest = PROGRAM_LIMITS.weeks.max - 1;
    expect(() =>
      assertValidVariants([sized(1), sized(longest, PROGRAM_LIMITS.sessionsPerWeek.max)]),
    ).not.toThrow();
  });

  it.each<[string, ProgramVariantInput]>([
    ["more weeks than a year", sized(PROGRAM_LIMITS.weeks.max)],
    ["a phase without weeks", variant({ phases: [{ kind: "tapering", weeks: 0 }] })],
    ["no phases", variant({ phases: [], weeks: [] })],
    ["no sessions", sized(1, 0)],
    ["too many sessions per week", sized(1, PROGRAM_LIMITS.sessionsPerWeek.max + 1)],
    ["fewer weeks than its phases", variant({ weeks: variant().weeks.slice(1) })],
    [
      "a week with another number of sessions",
      variant({ weeks: [{ sessions: [] }, ...variant().weeks.slice(1)] }),
    ],
    [
      "no taper at the end",
      variant({
        phases: [
          { kind: "tapering", weeks: 1 },
          { kind: "build_up", weeks: 2 },
        ],
      }),
    ],
    [
      "two tapers",
      variant({
        phases: [
          { kind: "tapering", weeks: 2 },
          { kind: "tapering", weeks: 1 },
        ],
      }),
    ],
    ["a load factor that is too high", programVariant(WORKOUT, { loadFactor: 3.5 })],
    ["a load factor finer than stored", programVariant(WORKOUT, { loadFactor: 1.005 })],
  ])("refuses a variant with %s", (_case, broken) => {
    let refusal: unknown;
    try {
      assertValidVariants([variant(), broken]);
    } catch (error) {
      refusal = error;
    }
    expect(refusal).toMatchObject({
      status: 422,
      code: "E.PROGRAM.INVALID_VARIANT",
      details: { variantIndex: 1 },
    });
  });

  it("refuses a program without variants, or with too many", () => {
    for (const count of [0, PROGRAM_LIMITS.variants.max + 1]) {
      expect(() => assertValidVariants(Array.from({ length: count }, () => variant()))).toThrow(
        "A program has 1 to 10 variants",
      );
    }
  });
});
