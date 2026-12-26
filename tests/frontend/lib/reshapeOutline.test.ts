import { describe, expect, it } from "vitest";
import {
  calculateVibeformParameters,
  type VibeformMetrics,
} from "../../../apps/frontend/src/lib/vibeform";
import outlines from "../../../apps/frontend/src/lib/vibeform/templates/buildOutlines.json";
import { BUILD_SIZE } from "../../../apps/frontend/src/lib/vibeform/templates/buildSize";
import { reshapeOutline } from "../../../apps/frontend/src/lib/vibeform/templates/reshapeOutline";

const neutral: VibeformMetrics = {
  intelligence: 0.5,
  regeneration: 0.5,
  agility: 0.5,
  explosivity: 0.5,
  endurance: 0.5,
  strength: 0.5,
  upperBodyLoad: 0.5,
  lowerBodyLoad: 0.5,
  bmi: null,
  heightCm: null,
};
const geometry = (change: Partial<VibeformMetrics> = {}) =>
  calculateVibeformParameters({ ...neutral, ...change }).geometry;
const numbers = (outline: string) => outline.match(/-?\d+(?:\.\d+)?/g)!.map(Number);
const builds = Object.entries(outlines);

describe("reshapeOutline (ADR-064)", () => {
  it.each(builds)("keeps the designed %s outline for a neutral athlete", (_name, shapes) => {
    for (const outline of Object.values(shapes)) {
      expect(outline).toMatch(/^[MLCZ\d\s-]+$/);
      expect(numbers(reshapeOutline(outline, geometry()))).toEqual(numbers(outline));
    }
  });

  it.each(["agility", "explosivity"] as const)(
    "lets %s move every part below the neck, not one body part",
    (vibe) => {
      const { head, ...body } = outlines.standard;
      for (const outline of Object.values(body)) {
        expect(reshapeOutline(outline, geometry({ [vibe]: 1 }))).not.toBe(
          reshapeOutline(outline, geometry()),
        );
      }
      expect(numbers(reshapeOutline(head, geometry({ [vibe]: 1 })))[0]).toBeCloseTo(
        numbers(head)[0],
        0,
      );
    },
  );

  it("widens the upper region with upper load and leaves the feet alone", () => {
    const strong = geometry({ upperBodyLoad: 1 });
    const middle = BUILD_SIZE.width / 2;
    const halfWidth = (outline: string) =>
      Math.max(...numbers(outline).filter((_, index) => index % 2 === 0)) - middle;

    expect(halfWidth(reshapeOutline("M900 500", strong))).toBeGreaterThan(900 - middle);
    expect(reshapeOutline("M900 2300", strong)).toBe("M900.0 2300.0");
  });
});
