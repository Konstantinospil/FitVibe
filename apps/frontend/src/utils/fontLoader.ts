/**
 * Deferred, subsetted font loading.
 * Public routes (login) load Inter woff2 subsets only. Authenticated routes add Roboto Flex.
 * unicode-range keeps English login on the latin file (~48KB) instead of full variable TTFs.
 * font-display: optional prevents a late Inter swap from becoming the LCP timestamp.
 *
 * Faces are registered with the CSS Font Loading API (`new FontFace` +
 * `document.fonts.add`) rather than an injected `<style>`: the production CSP
 * only allows the `<style>` bodies hashed at SSR time, so a style element
 * created in the browser is blocked and no font ever loads (issue 650). FontFace
 * objects are governed by `font-src 'self'`. Faces added this way still load
 * lazily: the browser fetches a subset only when text in its unicode-range
 * renders.
 */

import interLatin from "@fontsource-variable/inter/files/inter-latin-wght-normal.woff2?url";
import interLatinExt from "@fontsource-variable/inter/files/inter-latin-ext-wght-normal.woff2?url";
import interGreek from "@fontsource-variable/inter/files/inter-greek-wght-normal.woff2?url";
import { afterLargestPaintSettles } from "../hooks/useAfterLargestPaint.js";
import {
  GREEK_RANGE,
  LATIN_EXT_RANGE,
  LATIN_RANGE,
  type FontFaceDefinition,
} from "./fontFaceDefinitions.js";

export type { FontFaceDefinition } from "./fontFaceDefinitions.js";
export {
  LARGEST_PAINT_MAX_WAIT_MS,
  LARGEST_PAINT_QUIET_MS,
} from "../hooks/useAfterLargestPaint.js";

/**
 * Marker elements: a `<meta>` per font group (CSP-neutral, no inline style).
 * They make registration idempotent and let the visual-regression harness read
 * the exact font URLs the app registered.
 */
export const PUBLIC_FONT_MARKER_ID = "async-fonts";
export const APP_FONT_MARKER_ID = "async-fonts-app";

const interFace = (url: string, unicodeRange: string): FontFaceDefinition => ({
  family: "Inter",
  url,
  unicodeRange,
  weight: "100 900",
  display: "optional",
});

export const PUBLIC_FONT_FACES: readonly FontFaceDefinition[] = [
  interFace(interLatin, LATIN_RANGE),
  interFace(interLatinExt, LATIN_EXT_RANGE),
  interFace(interGreek, GREEK_RANGE),
];

const canRegisterFonts = (): boolean =>
  typeof window !== "undefined" &&
  typeof document !== "undefined" &&
  typeof FontFace !== "undefined" &&
  Boolean(document.fonts);

const registerFaces = (markerId: string, faces: readonly FontFaceDefinition[]): void => {
  if (!canRegisterFonts() || document.getElementById(markerId)) {
    return;
  }
  for (const face of faces) {
    document.fonts.add(
      new FontFace(face.family, `url("${face.url}") format("woff2-variations")`, {
        style: "normal",
        weight: face.weight,
        display: face.display,
        unicodeRange: face.unicodeRange,
      }),
    );
  }
  const marker = document.createElement("meta");
  marker.id = markerId;
  marker.name = "fitvibe:font-faces";
  marker.content = JSON.stringify(faces);
  document.head.appendChild(marker);
  requestAnimationFrame(() => {
    document.body.classList.add("fonts-loaded");
  });
};

/** Longest wait for an idle period before registering faces anyway. */
export const FONT_IDLE_TIMEOUT_MS = 3_000;
/** Delay used instead of an idle period where `requestIdleCallback` is missing. */
export const FONT_IDLE_FALLBACK_DELAY_MS = 2_000;
/**
 * Registers `task` at idle once the page's largest paint has settled.
 *
 * No face is needed for the page's main content to paint: Inter is
 * `font-display: optional` (not swapped in once text has painted) and Roboto
 * Flex swaps headings in whenever it arrives. Downloading faces before that
 * content paints still costs LCP: Lighthouse's simulated LCP counts every
 * request that finishes before the observed LCP paint, needed or not
 * (FRONTEND_AUTHENTICATED_STARTUP.md §3c, H17).
 */
const runWhenIdle = (task: () => void): void => {
  if (typeof window === "undefined") {
    return;
  }
  afterLargestPaintSettles(() => {
    if ("requestIdleCallback" in window) {
      window.requestIdleCallback(() => task(), { timeout: FONT_IDLE_TIMEOUT_MS });
      return;
    }
    setTimeout(task, FONT_IDLE_FALLBACK_DELAY_MS);
  });
};

/**
 * Inter subsets for login and other public pages. Does not load Roboto Flex.
 */
export const loadPublicFonts = (): void => {
  runWhenIdle(() => registerFaces(PUBLIC_FONT_MARKER_ID, PUBLIC_FONT_FACES));
};

/**
 * Roboto Flex heading font for authenticated chrome. Loaded in a separate chunk.
 */
export const loadAppFonts = (): void => {
  runWhenIdle(() => {
    void import("./appFontLoader.js").then(({ APP_FONT_FACES }) => {
      registerFaces(APP_FONT_MARKER_ID, APP_FONT_FACES);
    });
  });
};

/** @deprecated Use loadPublicFonts — kept as the bootstrap entry alias. */
export const loadFontsAsync = loadPublicFonts;
