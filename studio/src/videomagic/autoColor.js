// VideoMagic — automatic exposure, highlight/shadow and color correction.
//
// Samples a few frames of a clip (a detached copy of its source, so the
// preview never moves), measures them, and proposes a grade that a colorist
// would start from: neutral white balance, correct exposure, opened shadows,
// protected highlights, full tonal range, moderate contrast and saturation.
// The result fills the normal, editable grade sliders.
import { normalizeTone, toneCurve } from "./colorPipeline.js";

const SAMPLE_WIDTH = 160;
const SAMPLE_HEIGHT = 90;
const MAX_FRAMES = 6;

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lumaOf = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

/**
 * Measures RGBA pixel buffers (Uint8ClampedArray, 0-255) and returns the
 * statistics the correction is based on. Pure: easy to unit-test.
 */
export function measureFrames(buffers) {
  const histogram = new Float64Array(256);
  let count = 0;
  let sumLuma = 0;
  let sumLuma2 = 0;
  let sumSat = 0;
  let neutralR = 0;
  let neutralG = 0;
  let neutralB = 0;
  let neutralWeight = 0;

  for (const data of buffers) {
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 128) continue;
      const r = data[i] / 255;
      const g = data[i + 1] / 255;
      const b = data[i + 2] / 255;
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      const luma = lumaOf(r, g, b);
      const sat = max > 0 ? (max - min) / max : 0;
      histogram[Math.min(255, Math.round(luma * 255))] += 1;
      count += 1;
      sumLuma += luma;
      sumLuma2 += luma * luma;
      sumSat += sat;
      // Likely-neutral pixels (low saturation, usable brightness) carry the
      // light's color cast; saturated subjects (skin, sky, clothes) do not.
      if (luma > 0.12 && luma < 0.92 && sat < 0.45) {
        const w = (1 - sat / 0.45) ** 2;
        neutralR += r * w;
        neutralG += g * w;
        neutralB += b * w;
        neutralWeight += w;
      }
    }
  }
  if (!count) return null;

  const percentile = (p) => {
    const target = count * p;
    let acc = 0;
    for (let i = 0; i < 256; i += 1) {
      acc += histogram[i];
      if (acc >= target) return i / 255;
    }
    return 1;
  };
  const fractionBelow = (v) => histogram.slice(0, Math.round(v * 255) + 1).reduce((a, b) => a + b, 0) / count;
  const mean = sumLuma / count;
  return {
    count,
    mean,
    std: Math.sqrt(Math.max(0, sumLuma2 / count - mean * mean)),
    p01: percentile(0.01),
    p10: percentile(0.1),
    p50: percentile(0.5),
    p90: percentile(0.9),
    p99: percentile(0.99),
    darkFraction: fractionBelow(0.12),
    brightFraction: 1 - fractionBelow(0.94),
    saturation: sumSat / count,
    neutral: neutralWeight > count * 0.02
      ? [neutralR / neutralWeight, neutralG / neutralWeight, neutralB / neutralWeight]
      : null,
  };
}

/** Converts measurements into a grade. `strength` 0..1 scales the whole move. */
export function gradeFromStats(stats, strength = 1) {
  if (!stats) return null;
  const k = clamp(strength, 0, 1);

  // White balance: neutral areas should have equal R, G, B.
  let temperature = 0;
  let tint = 0;
  if (stats.neutral) {
    const [r, g, b] = stats.neutral;
    const avg = (r + g + b) / 3 || 1;
    // Inverse of whiteBalanceGains' slopes, 80% of the way so mood survives.
    const warmCast = (b - r) / avg; // >0 → too blue → warm it up
    const greenCast = (g - (r + b) / 2) / avg; // >0 → too green → add magenta
    temperature = clamp((warmCast / 0.6) * 100 * 0.8, -70, 70);
    tint = clamp((greenCast / 0.22) * 100 * 0.8, -60, 60);
  }

  // Exposure target: a natural mid level. Night or high-key scenes keep part
  // of their character, because the target follows the scene.
  const target = clamp(0.44 + (stats.mean - 0.44) * 0.25, 0.36, 0.52);
  const goal = stats.p50 + (target - stats.p50) * 0.8;
  const highest = stats.p99 > 0.93 ? 80 * clamp(1 - stats.brightFraction * 6, 0.35, 1) : 100;

  // Saturation toward a healthy average.
  const saturation = clamp((0.3 - stats.saturation) * 60, -12, 18);

  // The controls interact (contrast darkens what exposure lifted): estimate
  // exposure alone, settle levels and recovery for that, then solve exposure
  // once more through the complete curve. Tone curves are monotonic: percentiles map directly.
  let exposure = 0;
  let contrast = 0;
  let blacks = 0;
  let whites = 0;
  let shadows = 0;
  let highlights = 0;
  const solveExposure = () => {
    let low = -75;
    let high = highest;
    for (let step = 0; step < 14; step += 1) {
      exposure = (low + high) / 2;
      const median = toneCurve(stats.p50, { exposure, contrast, blacks, whites, shadows, highlights }, null, 0);
      if (median < goal) low = exposure;
      else high = exposure;
    }
  };
  solveExposure();
  const exposed = (v) => toneCurve(v, { exposure }, null, 0);
  const p10 = exposed(stats.p10);
  const p90 = exposed(stats.p90);
  blacks = clamp(-((exposed(stats.p01) - 0.02) / 0.12) * 100, -70, 30);
  whites = clamp(((0.96 - exposed(stats.p99)) / 0.12) * 60, -40, 70);
  shadows = clamp(((0.2 - p10) / 0.2) * 45 + stats.darkFraction * 40, 0, 60);
  highlights = clamp(-(((p90 - 0.82) / 0.18) * 40 + stats.brightFraction * 160), -70, 0);
  contrast = clamp((0.62 - (p90 - p10)) * 70, -15, 30);
  solveExposure();

  const s = (v) => Math.round(v * k);
  return {
    temperature: s(temperature),
    tint: s(tint),
    saturation: s(saturation),
    tone: normalizeTone({
      exposure: s(exposure),
      contrast: s(contrast),
      highlights: s(highlights),
      shadows: s(shadows),
      whites: s(whites),
      blacks: s(blacks),
    }),
  };
}

function once(target, event, timeoutMs) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => done(reject, new Error(`timeout: ${event}`)), timeoutMs);
    const onEvent = () => done(resolve);
    const onError = () => done(reject, new Error("media error"));
    function done(fn, arg) {
      clearTimeout(timer);
      target.removeEventListener(event, onEvent);
      target.removeEventListener("error", onError);
      fn(arg);
    }
    target.addEventListener(event, onEvent, { once: true });
    target.addEventListener("error", onError, { once: true });
  });
}

/**
 * Samples a timeline clip. Videos use frames spread over the part that is on
 * the timeline, read from a detached copy.
 */
export async function sampleSource(segment) {
  const canvas = document.createElement("canvas");
  canvas.width = SAMPLE_WIDTH;
  canvas.height = SAMPLE_HEIGHT;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  const grab = (visual) => {
    context.clearRect(0, 0, SAMPLE_WIDTH, SAMPLE_HEIGHT);
    context.drawImage(visual, 0, 0, SAMPLE_WIDTH, SAMPLE_HEIGHT);
    return context.getImageData(0, 0, SAMPLE_WIDTH, SAMPLE_HEIGHT).data;
  };
  const remote = /^https?:/.test(segment.src);

  if (segment.type !== "video") {
    const image = new Image();
    if (remote) image.crossOrigin = "anonymous";
    image.src = segment.src;
    await image.decode();
    return [grab(image)];
  }

  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  if (remote) video.crossOrigin = "anonymous";
  video.src = segment.src;
  try {
    await once(video, "loadeddata", 15000);
    const duration = Number.isFinite(video.duration) ? video.duration : 0;
    const from = clamp(Number(segment.sourceStart) || 0, 0, duration);
    const used = Number(segment.sourceDuration)
      || (Number(segment.duration) || duration) * (Number(segment.playbackRate) || 1);
    const to = clamp(from + used, from, duration);
    const count = to - from < 0.2 ? 1 : MAX_FRAMES;
    const frames = [];
    for (let i = 0; i < count; i += 1) {
      const time = from + ((i + 0.5) / count) * (to - from);
      const seeked = once(video, "seeked", 8000);
      video.currentTime = time;
      await seeked;
      frames.push(grab(video));
    }
    return frames;
  } finally {
    video.removeAttribute("src");
    video.load();
  }
}

/** Corrects each clip on its own; clips that cannot be read are skipped. */
export async function autoGradeSegments(segments, strength = 1) {
  const grades = new Map();
  for (const segment of segments) {
    if (!segment.src) continue;
    try {
      const grade = gradeFromStats(measureFrames(await sampleSource(segment)), strength);
      if (grade) grades.set(segment.id, grade);
    } catch (error) {
      console.warn("Clip skipped by automatic color", error);
    }
  }
  return grades;
}
