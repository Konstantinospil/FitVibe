"use strict";

/**
 * Non-text contrast (WCAG 2.2 SC 1.4.11) for single-colour SVG icons.
 *
 * axe-core checks text contrast only; it cannot tell which pixels of an image
 * carry meaning, and it skips decorative images (alt=""). Icons drawn with one
 * or a few flat paints (fill/stroke) can still be measured exactly: every paint
 * in the SVG is compared with the effective background behind the <img>.
 *
 * The colour maths below is pure and covered by non-text-contrast.test.cjs;
 * the browser side only collects the SVG source and the background layers.
 */

/** WCAG 2.2 SC 1.4.11: graphical objects need at least 3:1 against adjacent colours. */
const NON_TEXT_CONTRAST_MIN_RATIO = 3;

const OPAQUE = 1;
const CHANNEL_MAX = 255;
const HEX_BASE = 16;
// WCAG 2.x relative luminance (sRGB) constants.
const SRGB_LINEAR_THRESHOLD = 0.04045;
const SRGB_LINEAR_DIVISOR = 12.92;
const SRGB_GAMMA_OFFSET = 0.055;
const SRGB_GAMMA_DIVISOR = 1.055;
const SRGB_GAMMA = 2.4;
const LUMINANCE_WEIGHTS = { r: 0.2126, g: 0.7152, b: 0.0722 };
const CONTRAST_FLARE = 0.05;

const NO_PAINT = new Set(["none", "transparent"]);

function parseHex(value) {
  const hex = value.slice(1);
  if (!/^[0-9a-f]+$/i.test(hex) || ![3, 4, 6, 8].includes(hex.length)) return null;
  const digits = hex.length <= 4 ? [...hex].map((digit) => digit + digit) : hex.match(/../g);
  const [r, g, b, a] = digits.map((pair) => Number.parseInt(pair, HEX_BASE));
  return { r, g, b, a: a === undefined ? OPAQUE : a / CHANNEL_MAX };
}

function parseRgbFunction(value) {
  const match = /^rgba?\(([^)]+)\)$/i.exec(value);
  if (!match) return null;
  const parts = match[1]
    .replace(/\//g, " ")
    .split(/[\s,]+/)
    .filter(Boolean);
  if (parts.length < 3 || parts.length > 4) return null;
  const channel = (part) =>
    part.endsWith("%") ? (Number.parseFloat(part) / 100) * CHANNEL_MAX : Number.parseFloat(part);
  const alpha = (part) =>
    part.endsWith("%") ? Number.parseFloat(part) / 100 : Number.parseFloat(part);
  const [r, g, b] = parts.slice(0, 3).map(channel);
  const a = parts[3] === undefined ? OPAQUE : alpha(parts[3]);
  if ([r, g, b, a].some((number) => !Number.isFinite(number))) return null;
  return { r, g, b, a };
}

/** Parses the colour forms the browser and SVG sources use here: #hex, rgb(), rgba(). */
function parseColor(value) {
  const normalized = String(value).trim();
  const color = normalized.startsWith("#") ? parseHex(normalized) : parseRgbFunction(normalized);
  if (!color) {
    throw new Error(`Unsupported colour for non-text contrast: "${normalized}"`);
  }
  return color;
}

/** Every flat paint (fill/stroke, attribute or inline style) an SVG source uses. */
function extractSvgPaints(svgSource) {
  const paints = new Set();
  const collect = (raw) => {
    const value = raw.trim();
    if (!value || NO_PAINT.has(value.toLowerCase())) return;
    if (/^(url\(|currentcolor|inherit|context-)/i.test(value)) {
      throw new Error(`Non-flat SVG paint cannot be measured: "${value}"`);
    }
    paints.add(value);
  };
  for (const match of svgSource.matchAll(/\s(?:fill|stroke)\s*=\s*"([^"]*)"/gi)) {
    collect(match[1]);
  }
  for (const match of svgSource.matchAll(/(?:^|[;\s"'])(?:fill|stroke)\s*:\s*([^;"']+)/gi)) {
    collect(match[1]);
  }
  if (paints.size === 0) {
    throw new Error("SVG has no flat fill or stroke paint to measure");
  }
  return [...paints];
}

/** Composites a colour over an opaque backdrop (source-over). */
function composite(top, bottom) {
  const mix = (channel) => top[channel] * top.a + bottom[channel] * (OPAQUE - top.a);
  return { r: mix("r"), g: mix("g"), b: mix("b"), a: OPAQUE };
}

/** Background layers listed nearest first; the result is the opaque colour seen behind. */
function resolveBackground(layers) {
  const parsed = layers.map(parseColor);
  const opaqueIndex = parsed.findIndex((layer) => layer.a >= OPAQUE);
  if (opaqueIndex === -1) {
    throw new Error("No opaque background found behind the icon");
  }
  return parsed
    .slice(0, opaqueIndex)
    .reduceRight((backdrop, layer) => composite(layer, backdrop), parsed[opaqueIndex]);
}

function relativeLuminance(color) {
  const linear = (channel) => {
    const srgb = channel / CHANNEL_MAX;
    return srgb <= SRGB_LINEAR_THRESHOLD
      ? srgb / SRGB_LINEAR_DIVISOR
      : ((srgb + SRGB_GAMMA_OFFSET) / SRGB_GAMMA_DIVISOR) ** SRGB_GAMMA;
  };
  return (
    LUMINANCE_WEIGHTS.r * linear(color.r) +
    LUMINANCE_WEIGHTS.g * linear(color.g) +
    LUMINANCE_WEIGHTS.b * linear(color.b)
  );
}

function contrastRatio(first, second) {
  const [lighter, darker] = [relativeLuminance(first), relativeLuminance(second)].sort(
    (a, b) => b - a,
  );
  return (lighter + CONTRAST_FLARE) / (darker + CONTRAST_FLARE);
}

/**
 * Lowest paint-vs-background ratio for one icon. A translucent paint is
 * composited over the background first, as the browser draws it.
 */
function evaluateIconContrast({ svgSource, backgroundLayers }) {
  const background = resolveBackground(backgroundLayers);
  const results = extractSvgPaints(svgSource).map((paint) => {
    const color = parseColor(paint);
    const drawn = color.a >= OPAQUE ? color : composite(color, background);
    return { paint, ratio: contrastRatio(drawn, background) };
  });
  const lowest = results.reduce((min, result) => (result.ratio < min.ratio ? result : min));
  return { background, results, lowest };
}

/**
 * Collects, for every <img> matching the selector, its SVG source and the
 * background-color of each ancestor up to the first opaque one. A background
 * image on the way makes the backdrop unmeasurable, so it is reported, not guessed.
 */
async function collectIconBackdrops(page, selector) {
  return page.evaluate(async (iconSelector) => {
    const icons = [...document.querySelectorAll(iconSelector)].filter(
      (element) => element instanceof HTMLImageElement,
    );
    return Promise.all(
      icons.map(async (icon) => {
        const response = await fetch(icon.currentSrc || icon.src);
        const svgSource = await response.text();
        const backgroundLayers = [];
        let blockedBy = null;
        for (let node = icon; node instanceof Element; node = node.parentElement) {
          const style = window.getComputedStyle(node);
          if (style.backgroundImage && style.backgroundImage !== "none") {
            blockedBy = node.tagName.toLowerCase() + (node.className ? `.${node.className}` : "");
            break;
          }
          backgroundLayers.push(style.backgroundColor);
          if (!/rgba\(.*,\s*0(\.\d+)?\)$|transparent/i.test(style.backgroundColor)) break;
        }
        return {
          src: icon.getAttribute("src"),
          theme: document.documentElement.getAttribute("data-theme"),
          svgSource,
          backgroundLayers,
          blockedBy,
        };
      }),
    );
  }, selector);
}

/** Fails with every icon under the WCAG 1.4.11 minimum, naming its paint and backdrop. */
async function assertNonTextContrast(page, selector, minRatio = NON_TEXT_CONTRAST_MIN_RATIO) {
  const icons = await collectIconBackdrops(page, selector);
  if (icons.length === 0) {
    throw new Error(`No icons matched "${selector}"; the contrast check would pass vacuously`);
  }
  const failures = [];
  for (const icon of icons) {
    if (icon.blockedBy) {
      failures.push(`${icon.src}: backdrop has a background image (${icon.blockedBy})`);
      continue;
    }
    const { background, lowest } = evaluateIconContrast(icon);
    if (lowest.ratio < minRatio) {
      const backdrop = `rgb(${Math.round(background.r)}, ${Math.round(background.g)}, ${Math.round(background.b)})`;
      failures.push(
        `${icon.src} [theme=${icon.theme}]: paint ${lowest.paint} on ${backdrop} is ` +
          `${lowest.ratio.toFixed(2)}:1, below ${minRatio}:1`,
      );
    }
  }
  if (failures.length > 0) {
    throw new Error(`Non-text contrast (WCAG 1.4.11) failures:\n${failures.join("\n")}`);
  }
  return icons.length;
}

module.exports = {
  NON_TEXT_CONTRAST_MIN_RATIO,
  parseColor,
  extractSvgPaints,
  resolveBackground,
  relativeLuminance,
  contrastRatio,
  evaluateIconContrast,
  collectIconBackdrops,
  assertNonTextContrast,
};
