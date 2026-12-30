// VideoMagic — free-form, text and image masks.
//
// mask.type "path"  → mask.points: [{ x, y, c? }] in the mask box (0..1);
//                     `c` marks a corner, other points are smoothed.
// mask.type "text"  → mask.text, mask.fontId
// mask.type "image" → mask.image: a PNG data URL whose alpha is the shape
//
// One painter serves the preview (as a CSS mask image) and every export path.
import { useSyncExternalStore } from "react";
import { ensureCaptionFontLoaded, resolveCaptionFontFamily, resolveCaptionFontWeight } from "../lib/captionFonts.js";

const corner = (x, y) => ({ x, y, c: true });
const round = (x, y) => ({ x, y });

/** Ready-made shapes. All are plain points, so every one can be reshaped. */
export const MASK_SHAPES = Object.freeze([
  { id: "blob", aspect: 1.2, points: [round(0.5, 0.02), round(0.86, 0.14), round(0.98, 0.52), round(0.8, 0.9), round(0.42, 0.97), round(0.08, 0.78), round(0.03, 0.36), round(0.2, 0.1)] },
  { id: "heart", aspect: 1.08, points: [corner(0.5, 0.24), round(0.74, 0.02), round(0.99, 0.3), round(0.8, 0.68), corner(0.5, 1), round(0.2, 0.68), round(0.01, 0.3), round(0.26, 0.02)] },
  { id: "star", aspect: 1.05, points: Array.from({ length: 10 }, (_, i) => {
    const radius = i % 2 ? 0.21 : 0.525;
    const angle = (Math.PI * i) / 5;
    return corner(0.5 + radius * Math.sin(angle), 0.525 - radius * Math.cos(angle));
  }) },
  { id: "person", aspect: 0.9, points: [round(0.5, 0), round(0.66, 0.08), round(0.69, 0.26), round(0.61, 0.43), round(0.62, 0.54), round(0.86, 0.63), round(0.97, 0.78), corner(1, 1), corner(0, 1), round(0.03, 0.78), round(0.14, 0.63), round(0.38, 0.54), round(0.39, 0.43), round(0.31, 0.26), round(0.34, 0.08)] },
  { id: "bubble", aspect: 1.25, points: [round(0.5, 0), round(0.86, 0.08), round(1, 0.4), round(0.86, 0.72), corner(0.5, 0.79), corner(0.2, 1), corner(0.26, 0.75), round(0.05, 0.6), round(0.02, 0.24), round(0.2, 0.05)] },
  { id: "drop", aspect: 0.72, points: [corner(0.5, 0), round(0.82, 0.4), round(1, 0.7), round(0.82, 0.94), round(0.5, 1), round(0.18, 0.94), round(0, 0.7), round(0.18, 0.4)] },
  { id: "hexagon", aspect: 1.15, points: [corner(0.25, 0), corner(0.75, 0), corner(1, 0.5), corner(0.75, 1), corner(0.25, 1), corner(0, 0.5)] },
  { id: "bolt", aspect: 0.62, points: [corner(0.62, 0), corner(0.05, 0.56), corner(0.44, 0.56), corner(0.3, 1), corner(0.95, 0.38), corner(0.55, 0.38)] },
]);

export const isAdvancedMask = (mask) => ["path", "text", "image"].includes(mask?.type);
export const maskPoints = (mask) => (mask?.points?.length >= 3 ? mask.points : MASK_SHAPES[0].points);

/** Closed smooth outline as cubic segments [c1x, c1y, c2x, c2y, x, y]. */
export function outlineSegments(points) {
  const at = (i) => points[(i + points.length) % points.length];
  return points.map((from, i) => {
    const before = at(i - 1);
    const to = at(i + 1);
    const after = at(i + 2);
    const a = from.c ? 0 : 1 / 6;
    const b = to.c ? 0 : 1 / 6;
    return [
      from.x + (to.x - before.x) * a, from.y + (to.y - before.y) * a,
      to.x - (after.x - from.x) * b, to.y - (after.y - from.y) * b,
      to.x, to.y,
    ];
  });
}

/** SVG path data for the outline, scaled to width × height. */
export function outlinePath(points, width = 1, height = 1) {
  const n = (value, i) => Math.round(value * (i % 2 ? height : width) * 1000) / 1000;
  const curves = outlineSegments(points).map((segment) => `C${segment.map(n).join(" ")}`);
  return `M${n(points[0].x, 0)} ${n(points[0].y, 1)}${curves.join("")}Z`;
}

/** Midpoint of the curve leaving point `index`, where a new point can go. */
export function curveMiddle(points, index) {
  const from = points[index];
  const [ax, ay, bx, by, x, y] = outlineSegments(points)[index];
  return { x: (from.x + 3 * ax + 3 * bx + x) / 8, y: (from.y + 3 * ay + 3 * by + y) / 8 };
}

function paintText(context, mask, geometry, left, top) {
  const lines = String(mask.text || "").split("\n").map((line) => line.trim()).filter(Boolean);
  if (!lines.length) return;
  const family = resolveCaptionFontFamily(mask.fontId);
  const weight = mask.fontId && mask.fontId !== "default" ? resolveCaptionFontWeight(mask.fontId) : 900;
  const setSize = (size) => { context.font = `${weight} ${size}px ${family}`; };
  context.textAlign = "left";
  context.textBaseline = "alphabetic";
  setSize(100);
  const measures = lines.map((line) => context.measureText(line));
  const inkWidth = (m) => m.actualBoundingBoxLeft + m.actualBoundingBoxRight;
  // Stack lines by the ink they actually use, so big titles stay compact.
  const ascents = measures.map((m) => m.actualBoundingBoxAscent);
  const descents = measures.map((m) => Math.max(0, m.actualBoundingBoxDescent));
  const gap = 0.16 * Math.max(...ascents);
  const baselines = [];
  let bottom = 0;
  ascents.forEach((ascent, index) => {
    baselines.push(bottom + (index ? gap : 0) + ascent);
    bottom = baselines[index] + descents[index];
  });
  const scale = Math.min(geometry.width / Math.max(1, ...measures.map(inkWidth)), geometry.height / Math.max(1, bottom));
  setSize(100 * scale);
  const y = top + (geometry.height - bottom * scale) / 2;
  lines.forEach((line, index) => {
    const m = measures[index];
    const x = left + (geometry.width - inkWidth(m) * scale) / 2 + m.actualBoundingBoxLeft * scale;
    context.fillText(line, x, y + baselines[index] * scale);
  });
}

/** Fills the mask with the context's current fill, filter and compositing. */
export function paintAdvancedMask(context, mask, geometry, x = 0, y = 0) {
  const left = x + geometry.centerX - geometry.width / 2;
  const top = y + geometry.centerY - geometry.height / 2;
  if (mask.type === "path") {
    const points = maskPoints(mask);
    const px = (value) => left + value * geometry.width;
    const py = (value) => top + value * geometry.height;
    context.beginPath();
    context.moveTo(px(points[0].x), py(points[0].y));
    for (const [ax, ay, bx, by, ex, ey] of outlineSegments(points)) {
      context.bezierCurveTo(px(ax), py(ay), px(bx), py(by), px(ex), py(ey));
    }
    context.fill();
  } else if (mask.type === "text") {
    paintText(context, mask, geometry, left, top);
  } else {
    const image = images.get(mask.image)?.element;
    if (!image) return;
    const scale = Math.min(geometry.width / image.naturalWidth, geometry.height / image.naturalHeight);
    const width = image.naturalWidth * scale;
    const height = image.naturalHeight * scale;
    context.drawImage(image, left + (geometry.width - width) / 2, top + (geometry.height - height) / 2, width, height);
  }
}

// ------------------------------------------------------------- resources
const images = new Map(); // data URL → { promise, element }
const fonts = new Map(); // font + text → promise
const listeners = new Set();
let revision = 0;
const announce = () => { revision += 1; listeners.forEach((listener) => listener()); };

/** Loads what a mask needs. Resolves immediately once it is ready. */
export function prepareMask(mask) {
  if (mask?.type === "image" && mask.image) {
    if (!images.has(mask.image)) {
      const entry = { element: null };
      const element = new Image();
      element.src = mask.image;
      entry.promise = element.decode().then(() => { entry.element = element; announce(); }, () => {});
      images.set(mask.image, entry);
    }
    return images.get(mask.image).promise;
  }
  if (mask?.type === "text" && mask.fontId && mask.fontId !== "default") {
    const key = `${mask.fontId}\n${mask.text}`;
    if (!fonts.has(key)) {
      fonts.set(key, Promise.resolve(ensureCaptionFontLoaded(mask.fontId, mask.text)).then(announce, (error) => {
        console.warn("Mask font unavailable; using the system font", error);
        fonts.delete(key);
      }));
    }
    return fonts.get(key);
  }
  return Promise.resolve();
}

/** Call before exporting: frames must never be drawn with a mask still loading. */
export const prepareMasks = (segments) => Promise.all(segments.map((segment) => prepareMask(segment?.mask)));

/** Re-renders the preview when a font or image becomes available. */
export function useMaskRevision() {
  return useSyncExternalStore(
    (listener) => { listeners.add(listener); return () => listeners.delete(listener); },
    () => revision,
  );
}

// --------------------------------------------------------------- preview
const urls = new Map();

/** The mask as an image URL for CSS, drawn by the same painter as the export. */
export function advancedMaskUrl(mask, width, height, geometry, feather) {
  void prepareMask(mask);
  const key = JSON.stringify([mask, width, height, revision]);
  const cached = urls.get(key);
  if (cached) return cached;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  drawMaskLayer(canvas.getContext("2d"), mask, geometry, feather, width, height);
  const url = canvas.toDataURL();
  urls.set(key, url);
  if (urls.size > 24) urls.delete(urls.keys().next().value);
  return url;
}

function drawMaskLayer(context, mask, geometry, feather, width, height) {
  context.fillStyle = "#fff";
  if (mask.inverted) {
    context.fillRect(0, 0, width, height);
    context.globalCompositeOperation = "destination-out";
  }
  if (feather) context.filter = `blur(${feather}px)`;
  paintAdvancedMask(context, mask, geometry);
}

// ---------------------------------------------------------------- upload
/**
 * Turns pixels into a silhouette (alpha only). Pictures with transparency use
 * it; opaque ones use the contrast with the border color. Pure, for tests.
 */
export function silhouetteAlpha(data, width, height) {
  const total = width * height;
  const alpha = new Uint8ClampedArray(total);
  let transparent = 0;
  for (let i = 0; i < total; i += 1) if (data[i * 4 + 3] < 200) transparent += 1;
  if (transparent > total * 0.01) {
    for (let i = 0; i < total; i += 1) alpha[i] = data[i * 4 + 3];
    return alpha;
  }
  const edge = [0, 0, 0];
  let count = 0;
  const visit = (i) => { for (let c = 0; c < 3; c += 1) edge[c] += data[i * 4 + c]; count += 1; };
  for (let x = 0; x < width; x += 1) { visit(x); visit((height - 1) * width + x); }
  for (let y = 0; y < height; y += 1) { visit(y * width); visit(y * width + width - 1); }
  const background = edge.map((sum) => sum / count);
  for (let i = 0; i < total; i += 1) {
    const distance = Math.hypot(...background.map((value, c) => data[i * 4 + c] - value));
    alpha[i] = ((distance - 40) / 60) * 255; // clamped by the array type
  }
  return alpha;
}

/** Reads a picture file and returns { image, aspect } for an "image" mask. */
export async function readSilhouette(file) {
  const url = URL.createObjectURL(file);
  try {
    const picture = new Image();
    picture.src = url;
    await picture.decode();
    const sourceWidth = picture.naturalWidth || 512;
    const sourceHeight = picture.naturalHeight || 512;
    const scale = Math.min(1, 640 / Math.max(sourceWidth, sourceHeight));
    const canvas = document.createElement("canvas");
    const width = canvas.width = Math.max(1, Math.round(sourceWidth * scale));
    const height = canvas.height = Math.max(1, Math.round(sourceHeight * scale));
    const context = canvas.getContext("2d", { willReadFrequently: true });
    context.drawImage(picture, 0, 0, width, height);
    const pixels = context.getImageData(0, 0, width, height);
    const alpha = silhouetteAlpha(pixels.data, width, height);
    let [x0, y0, x1, y1] = [width, height, -1, -1];
    for (let i = 0; i < alpha.length; i += 1) {
      pixels.data.set([255, 255, 255, alpha[i]], i * 4);
      if (alpha[i] < 32) continue;
      const x = i % width;
      const y = (i - x) / width;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    if (x1 < 0) throw new Error("No silhouette found");
    canvas.width = x1 - x0 + 1; // crop to the shape
    canvas.height = y1 - y0 + 1;
    context.putImageData(pixels, -x0, -y0);
    return { image: canvas.toDataURL("image/png"), aspect: canvas.width / canvas.height };
  } finally {
    URL.revokeObjectURL(url);
  }
}
