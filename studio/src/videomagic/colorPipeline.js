// VideoMagic — color pipeline for Timeline Studio.
//
// Upstream approximated the grade with CSS filters (temperature through
// sepia + hue-rotate, which also shifts every hue). Here a grade becomes an
// SVG filter that the browser applies both to the preview <video> (CSS
// `filter: url(#…)`) and to export canvases (`ctx.filter = "url(#…)"`):
//
//   1. white balance — per-channel gains, luminance preserving
//   2. tone curve    — exposure (in linear light), blacks/whites levels,
//                      shadows/highlights recovery, contrast S-curve, and the
//                      lift/gamma/gain/offset color wheels, baked per channel
//                      into feComponentTransfer lookup tables
//   3. saturation    — feColorMatrix
//
// Everything is computed in sRGB values (color-interpolation-filters="sRGB")
// so the numbers match what the scopes show.

const TABLE_SIZE = 96;
const SVG_NS = "http://www.w3.org/2000/svg";
const MAX_FILTERS = 400;

export const DEFAULT_TONE = Object.freeze({
  exposure: 0, // -100..100 → -2..+2 EV
  contrast: 0, // -100..100
  highlights: 0, // -100..100 (negative recovers bright areas)
  shadows: 0, // -100..100 (positive opens dark areas)
  whites: 0, // -100..100 white point
  blacks: 0, // -100..100 black point
});

export const TONE_KEYS = Object.freeze(Object.keys(DEFAULT_TONE));

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const clamp01 = (value) => clamp(value, 0, 1);
const num = (value) => (Number.isFinite(Number(value)) ? Number(value) : 0);

export function normalizeTone(value = {}) {
  return Object.fromEntries(TONE_KEYS.map((key) => [key, clamp(num(value?.[key]), -100, 100)]));
}

export function isToneNeutral(tone = {}) {
  const normalized = normalizeTone(tone);
  return TONE_KEYS.every((key) => normalized[key] === 0);
}

function srgbToLinear(v) {
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
}

function linearToSrgb(v) {
  return v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055;
}

const smoothstep = (edge0, edge1, x) => {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
};

/** Unit RGB direction (zero-sum) for a wheel hue, so wheels tint without brightening. */
function wheelVector(wheel = {}) {
  const amount = clamp(num(wheel.saturation), 0, 100) / 100;
  if (!amount) return [0, 0, 0];
  const radians = (num(wheel.hue) * Math.PI) / 180;
  // Hue 0 = red, 120 = green, 240 = blue.
  const rgb = [0, 120, 240].map((offset) => Math.cos(radians - (offset * Math.PI) / 180));
  const mean = (rgb[0] + rgb[1] + rgb[2]) / 3;
  return rgb.map((c) => (c - mean) * amount);
}

/** White-balance gains for temperature/tint in -100..100, normalized to keep luminance. */
export function whiteBalanceGains(temperature = 0, tint = 0) {
  const t = clamp(num(temperature), -100, 100) / 100;
  const m = clamp(num(tint), -100, 100) / 100;
  const r = 1 + 0.28 * t + 0.06 * m;
  const g = 1 - 0.16 * m;
  const b = 1 - 0.32 * t + 0.06 * m;
  const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return [r / luma, g / luma, b / luma];
}

/**
 * The per-channel transfer curve: x (sRGB 0..1) → y (sRGB 0..1).
 * `channel` is 0/1/2 for R/G/B (color wheels differ per channel).
 */
export function toneCurve(x, tone, wheels, channel) {
  let v = clamp01(x);

  // Exposure in linear light (photographic stops).
  const ev = (num(tone.exposure) / 100) * 2;
  if (ev) v = clamp01(linearToSrgb(srgbToLinear(v) * 2 ** ev));

  // Levels: black and white points.
  const black = -(num(tone.blacks) / 100) * 0.12; // +blacks lifts, -blacks crushes
  const white = 1 - (num(tone.whites) / 100) * 0.12; // +whites brightens the top
  v = clamp01((v - black) / Math.max(0.05, white - black));

  // Shadows / highlights recovery: smooth, localized to each end.
  const shadows = num(tone.shadows) / 100;
  if (shadows) {
    const weight = 1 - smoothstep(0.0, 0.6, v);
    v = clamp01(v + shadows * 0.32 * weight * Math.sqrt(Math.max(v, 1e-4)) * (1 - v));
  }
  const highlights = num(tone.highlights) / 100;
  if (highlights) {
    const weight = smoothstep(0.4, 1.0, v);
    v = clamp01(v + highlights * 0.32 * weight * v * (1 - v) * 2);
  }

  // Contrast: symmetric S-curve around mid grey; never clips.
  const contrast = num(tone.contrast) / 100;
  if (contrast) {
    const k = contrast > 0 ? 1 + contrast * 1.4 : 1 / (1 - contrast * 0.8);
    v = v < 0.5 ? 0.5 * (2 * v) ** k : 1 - 0.5 * (2 * (1 - v)) ** k;
  }

  // Color wheels: lift (shadows), gamma (midtones), gain (highlights), offset.
  if (wheels) {
    const lift = wheelVector(wheels.shadows)[channel] * 0.25 + (num(wheels.shadows?.luminance) / 100) * 0.12;
    const gamma = wheelVector(wheels.midtones)[channel] * 0.45 + (num(wheels.midtones?.luminance) / 100) * 0.35;
    const gain = wheelVector(wheels.highlights)[channel] * 0.3 + (num(wheels.highlights?.luminance) / 100) * 0.25;
    const offset = wheelVector(wheels.offset)[channel] * 0.12 + (num(wheels.offset?.luminance) / 100) * 0.1;
    v = v * (1 + gain) + lift * (1 - v);
    v = clamp01(v) ** (1 / Math.max(0.2, 1 + gamma));
    v = clamp01(v + offset);
  }
  return clamp01(v);
}

function tableFor(tone, wheels, channel) {
  const values = new Array(TABLE_SIZE);
  for (let i = 0; i < TABLE_SIZE; i += 1) {
    values[i] = toneCurve(i / (TABLE_SIZE - 1), tone, wheels, channel).toFixed(4);
  }
  return values.join(" ");
}

function hasWheelWork(wheels) {
  if (!wheels) return false;
  return ["shadows", "midtones", "highlights", "offset"].some((key) => (
    num(wheels[key]?.saturation) !== 0 || num(wheels[key]?.luminance) !== 0
  ));
}

/** Stable key: rounding keeps animated grades from creating thousands of filters. */
function gradeKey(grade) {
  const round = (v) => Math.round(num(v) * 2) / 2;
  const wheel = (w = {}) => `${round(w.hue)},${round(w.saturation)},${round(w.luminance)}`;
  const tone = normalizeTone(grade.tone);
  return [
    round(grade.temperature), round(grade.tint), round(grade.saturation),
    ...TONE_KEYS.map((key) => round(tone[key])),
    wheel(grade.shadows), wheel(grade.midtones), wheel(grade.highlights), wheel(grade.offset),
  ].join("|");
}

function hash(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

const registry = new Map(); // key → id (insertion order = LRU order)
let container = null;

function ensureContainer() {
  if (container?.isConnected) return container;
  container = document.createElementNS(SVG_NS, "svg");
  container.setAttribute("aria-hidden", "true");
  container.setAttribute("width", "0");
  container.setAttribute("height", "0");
  container.style.cssText = "position:absolute;width:0;height:0;overflow:hidden;pointer-events:none";
  container.dataset.videomagic = "color-filters";
  (document.body || document.documentElement).appendChild(container);
  return container;
}

function buildFilter(id, grade) {
  const filter = document.createElementNS(SVG_NS, "filter");
  filter.setAttribute("id", id);
  filter.setAttribute("color-interpolation-filters", "sRGB");
  // Wider than the picture: a following blur must find real pixels, not a
  // transparent border, just outside the frame.
  filter.setAttribute("x", "-0.25");
  filter.setAttribute("y", "-0.25");
  filter.setAttribute("width", "1.5");
  filter.setAttribute("height", "1.5");

  const [r, g, b] = whiteBalanceGains(grade.temperature, grade.tint);
  const wb = document.createElementNS(SVG_NS, "feColorMatrix");
  wb.setAttribute("type", "matrix");
  wb.setAttribute("values", `${r.toFixed(4)} 0 0 0 0  0 ${g.toFixed(4)} 0 0 0  0 0 ${b.toFixed(4)} 0 0  0 0 0 1 0`);
  filter.appendChild(wb);

  const tone = normalizeTone(grade.tone);
  if (!isToneNeutral(tone) || hasWheelWork(grade)) {
    const transfer = document.createElementNS(SVG_NS, "feComponentTransfer");
    ["feFuncR", "feFuncG", "feFuncB"].forEach((name, channel) => {
      const func = document.createElementNS(SVG_NS, name);
      func.setAttribute("type", "table");
      func.setAttribute("tableValues", tableFor(tone, grade, channel));
      transfer.appendChild(func);
    });
    filter.appendChild(transfer);
  }

  const saturation = 1 + clamp(num(grade.saturation), -100, 100) / 100;
  if (Math.abs(saturation - 1) > 1e-3) {
    const sat = document.createElementNS(SVG_NS, "feColorMatrix");
    sat.setAttribute("type", "saturate");
    sat.setAttribute("values", saturation.toFixed(4));
    filter.appendChild(sat);
  }
  return filter;
}

/** True when this environment can host SVG reference filters (browser main thread). */
export function canUseSvgGrade() {
  return typeof document !== "undefined" && typeof document.createElementNS === "function";
}

/**
 * Returns a CSS filter value (`url(#id)`) applying `grade`, creating the SVG
 * filter on first use. `grade` follows Timeline Studio's normalized colorGrade
 * shape plus the VideoMagic `tone` object.
 */
export function getSvgGradeFilter(grade) {
  const key = gradeKey(grade);
  let id = registry.get(key);
  const root = ensureContainer();
  if (id && root.querySelector(`#${id}`)) {
    registry.delete(key);
    registry.set(key, id);
    return `url(#${id})`;
  }
  id = `vm-grade-${hash(key)}`;
  root.querySelector(`#${id}`)?.remove();
  root.appendChild(buildFilter(id, grade));
  registry.set(key, id);
  while (registry.size > MAX_FILTERS) {
    const [oldKey, oldId] = registry.entries().next().value;
    registry.delete(oldKey);
    root.querySelector(`#${oldId}`)?.remove();
  }
  return `url(#${id})`;
}
