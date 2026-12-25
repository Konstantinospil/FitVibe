/** The size of the Figma component "Vibeforms", in whose units the outlines are drawn. */
export const BUILD_SIZE = { width: 1183, height: 2365 } as const;

/** Room around the figure for lean, height and spread at their limits. */
const MARGIN = 320;

/** The drawing area of a build: the figure and its margin on every side. */
export const BUILD_VIEW = {
  x: -MARGIN,
  y: -MARGIN,
  width: BUILD_SIZE.width + MARGIN + MARGIN,
  height: BUILD_SIZE.height + MARGIN + MARGIN,
} as const;
