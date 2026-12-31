import * as server from "../../../apps/backend/src/modules/exercises/exercise.types.js";
import * as apps from "../../../packages/ui/src/exerciseTerms.js";

/** The apps offer exactly the values the server accepts (ADR-085). */
describe("fixed values of an exercise", () => {
  it("are the same in the apps and on the server", () => {
    expect(apps.MEASURE_METRICS).toEqual(server.MEASURE_METRICS);
    expect(apps.VIBE_CODES).toEqual(server.EXERCISE_VIBES);
    expect(apps.BODY_PARTS).toEqual(server.BODY_PARTS);
    expect(apps.EQUIPMENT).toEqual(server.EQUIPMENT);
  });
});
