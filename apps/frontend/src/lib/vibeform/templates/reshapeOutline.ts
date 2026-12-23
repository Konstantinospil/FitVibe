import { calculateVibeformParameters, type VibeformRenderParameters } from "../manipulation";

type Geometry = VibeformRenderParameters["geometry"];

/** The size of the Figma component "Vibeforms", in whose units the outlines are drawn. */
export const BUILD_SIZE = { width: 1183, height: 2365 } as const;

/** Heights where one region gives way to the next, as shares of the figure's height. */
const NECK = { from: 0.11, to: 0.16 } as const;
const WAIST = { from: 0.35, to: 0.55 } as const;

/** How strongly each property moves the outline, in drawing units per unit of difference. */
const SWAY = 120;
const SWAY_TURNS = 1.5;
const TILT = 1.5;
const FLARE = 0.35;

/** An athlete at the middle of every scale sees the outline exactly as it was designed. */
const NEUTRAL: Geometry = calculateVibeformParameters({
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
}).geometry;

const HALF = 0.5;

/** The point the figure turns and spreads around. */
export const BUILD_CENTRE = {
  x: BUILD_SIZE.width * HALF,
  y: BUILD_SIZE.height * HALF,
} as const;

const FULL_TURN = Math.PI + Math.PI;
const COORDINATE_DECIMALS = 1;

function blend({ from, to }: { from: number; to: number }, value: number): number {
  const share = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return HALF * (1 - Math.cos(Math.PI * share));
}

/**
 * Bends a whole outline by the athlete's values. Each property acts on every part of the
 * figure as a smooth function of position, so neighbouring shapes stay aligned:
 * strength widens regions, agility sways and tilts, explosivity flares the ends.
 */
export function reshapeOutline(outline: string, geometry: Geometry): string {
  const upperWidth =
    (geometry.upperScale * geometry.shoulderScale) / (NEUTRAL.upperScale * NEUTRAL.shoulderScale);
  const lowerWidth =
    (geometry.lowerScale * geometry.hipScale) / (NEUTRAL.lowerScale * NEUTRAL.hipScale);
  const mass = geometry.strokeScale / NEUTRAL.strokeScale;
  const sway = (geometry.curveTension - NEUTRAL.curveTension) * SWAY;
  const tilt = (geometry.asymmetry - NEUTRAL.asymmetry) * TILT;
  const flare = (geometry.flare - NEUTRAL.flare) * FLARE;
  const centre = BUILD_CENTRE.x;

  const reshape = (x: number, y: number): string => {
    const height = y / BUILD_SIZE.height;
    const belowNeck = blend(NECK, height);
    const lower = blend(WAIST, height);
    const width = (upperWidth + (lowerWidth - upperWidth) * lower) * mass;
    const fromMiddle = y / BUILD_CENTRE.y - 1;
    const spread = 1 + (width * (1 + flare * fromMiddle * fromMiddle) - 1) * belowNeck;
    const offset = x - centre;
    const nextX =
      centre + offset * spread + sway * Math.sin(FULL_TURN * SWAY_TURNS * height) * belowNeck;
    const nextY = y + offset * tilt * belowNeck;
    return `${nextX.toFixed(COORDINATE_DECIMALS)} ${nextY.toFixed(COORDINATE_DECIMALS)}`;
  };

  // The outlines hold absolute M, L, C and Z commands only, so numbers come in x y pairs.
  return outline.replace(/(-?\d+) (-?\d+)/g, (_pair, x: string, y: string) =>
    reshape(Number(x), Number(y)),
  );
}
