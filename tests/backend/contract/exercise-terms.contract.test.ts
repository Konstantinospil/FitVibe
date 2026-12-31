import * as server from "../../../apps/backend/src/modules/exercises/exercise.types.js";
import { EQUIPMENT } from "../../../packages/ui/src/exerciseEquipment.js";
import { MEASURE_METRICS } from "../../../packages/ui/src/exerciseMeasures.js";
import { BODY_PARTS, VIBE_CODES } from "../../../packages/ui/src/exerciseTerms.js";

/** The apps offer exactly the values the server accepts (ADR-085). */
describe("fixed values of an exercise", () => {
  it("are the same in the apps and on the server", () => {
    expect(MEASURE_METRICS).toEqual(server.MEASURE_METRICS);
    expect(VIBE_CODES).toEqual(server.EXERCISE_VIBES);
    expect(BODY_PARTS).toEqual(server.BODY_PARTS);
    expect(EQUIPMENT).toEqual(server.EQUIPMENT);
  });
});
