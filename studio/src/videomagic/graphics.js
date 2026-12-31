// VideoMagic — titles, logos and shapes with transparency.
//
// A graphic is a normal picture on the overlay track, so timing, keyframes,
// animations, masks and export already work. `segment.vmGraphic` keeps the
// recipe, so the picture can be edited and drawn again:
//   { kind: "text",  text, fontId, align, color, outline, outlineColor, shadow, box, boxColor }
//   { kind: "shape", shape, color, hollow, outline, outlineColor, shadow }
//   { kind: "logo",  image, mode: "original" | "cutout" | "silhouette", color, outline, outlineColor, shadow }
import { ensureCaptionFontLoaded, resolveCaptionFontFamily, resolveCaptionFontWeight } from "../lib/captionFonts.js";
import { getVisualOverlayContainBox } from "../lib/visualOverlayTimeline.js";
import { MASK_SHAPES, outlineSegments, silhouetteAlpha } from "./masks.js";

const corner = (x, y) => ({ x, y, c: true });
export const GRAPHIC_SHAPES = [
  { id: "rectangle", aspect: 1.8, points: [corner(0, 0), corner(1, 0), corner(1, 1), corner(0, 1)] },
  { id: "circle", aspect: 1, circle: true },
  { id: "arrow", aspect: 1.7, points: [corner(0, 0.3), corner(0.6, 0.3), corner(0.6, 0), corner(1, 0.5), corner(0.6, 1), corner(0.6, 0.7), corner(0, 0.7)] },
  ...MASK_SHAPES,
];

const TEXT = { kind: "text", fontId: "default", align: "center", color: "#ffffff", outline: 0, outlineColor: "#000000", shadow: true, box: 0, boxColor: "#000000" };
export const TEXT_STYLES = {
  plain: { color: "#ffffff", outline: 0, shadow: true, box: 0 },
  outline: { color: "#ffffff", outline: 5, outlineColor: "#000000", shadow: false, box: 0 },
  band: { color: "#ffffff", outline: 0, shadow: false, box: 0.65, boxColor: "#000000" },
  bold: { color: "#ffd400", outline: 6, outlineColor: "#141414", shadow: true, box: 0 },
};
export const newGraphic = {
  text: (text) => ({ ...TEXT, text }),
  shape: (shape = "heart") => ({ kind: "shape", shape, color: "#35ead9", hollow: false, outline: 0, outlineColor: "#ffffff", shadow: false }),
  logo: (image) => ({ kind: "logo", image, mode: "original", color: "#ffffff", outline: 0, outlineColor: "#ffffff", shadow: false }),
};

const EM = 160;
const LIMIT = 2400;

function canvasOf(width, height) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(2, Math.ceil(width));
  canvas.height = Math.max(2, Math.ceil(height));
  return canvas;
}

function castShadow(context, size) {
  context.shadowColor = "rgba(0, 0, 0, .65)";
  context.shadowBlur = size * 0.09;
  context.shadowOffsetY = size * 0.035;
}

async function drawText(graphic) {
  await ensureCaptionFontLoaded(graphic.fontId, graphic.text).catch(() => {}); // System font instead.
  const lines = graphic.text.split("\n").map((line) => line.trimEnd());
  const weight = graphic.fontId === "default" ? 800 : resolveCaptionFontWeight(graphic.fontId);
  const family = resolveCaptionFontFamily(graphic.fontId);
  const probe = canvasOf(2, 2).getContext("2d");
  probe.font = `${weight} ${EM}px ${family}`;
  const measures = lines.map((line) => probe.measureText(line || " "));
  // Italic and script letters can reach outside their advance width.
  const left = Math.max(0, ...measures.map((m) => m.actualBoundingBoxLeft));
  const widest = Math.max(1, ...measures.map((m) => Math.max(m.width, m.actualBoundingBoxRight)));
  const ascent = Math.max(EM * 0.6, ...measures.map((m) => m.actualBoundingBoxAscent));
  const descent = Math.max(0, ...measures.map((m) => m.actualBoundingBoxDescent));
  const stroke = EM * 0.022 * graphic.outline;
  const edge = Math.max(stroke, graphic.shadow ? EM * 0.16 : EM * 0.03);
  const padX = graphic.box ? EM * 0.34 : 0, padY = graphic.box ? EM * 0.2 : 0;
  const leading = Math.max(EM * 1.12, (ascent + descent) * 1.04);
  const width = left + widest + 2 * (edge + padX);
  const height = ascent + descent + leading * (lines.length - 1) + 2 * (edge + padY);
  const scale = Math.min(1, LIMIT / width, LIMIT / height);
  const canvas = canvasOf(width * scale, height * scale);
  const context = canvas.getContext("2d");
  context.scale(scale, scale);
  if (graphic.box) {
    context.globalAlpha = graphic.box;
    context.fillStyle = graphic.boxColor;
    context.beginPath();
    context.roundRect(edge / 2, edge / 2, width - edge, height - edge, EM * 0.16);
    context.fill();
    context.globalAlpha = 1;
  }
  context.font = probe.font;
  context.lineJoin = "round";
  const paint = (draw) => lines.forEach((line, index) => {
    const free = widest - Math.max(measures[index].width, measures[index].actualBoundingBoxRight);
    const x = edge + padX + left + free * ({ left: 0, right: 1 }[graphic.align] ?? 0.5);
    draw(line, x, edge + padY + ascent + leading * index);
  });
  if (graphic.shadow) castShadow(context, EM);
  if (stroke) {
    context.lineWidth = stroke * 2;
    context.strokeStyle = graphic.outlineColor;
    paint((line, x, y) => context.strokeText(line, x, y));
    context.shadowColor = "transparent";
  }
  context.fillStyle = graphic.color;
  paint((line, x, y) => context.fillText(line, x, y));
  return canvas;
}

function drawShape(graphic) {
  const shape = GRAPHIC_SHAPES.find(({ id }) => id === graphic.shape) ?? GRAPHIC_SHAPES[0];
  const size = 800;
  const width = shape.aspect >= 1 ? size : size * shape.aspect, height = width / shape.aspect;
  const line = graphic.hollow ? Math.max(3, graphic.outline) : graphic.outline;
  const stroke = size * 0.008 * line;
  const edge = stroke / 2 + (graphic.shadow ? size * 0.12 : 4);
  const canvas = canvasOf(width + 2 * edge, height + 2 * edge);
  const context = canvas.getContext("2d");
  context.translate(edge, edge);
  context.beginPath();
  if (shape.circle) context.ellipse(width / 2, height / 2, width / 2, height / 2, 0, 0, Math.PI * 2);
  else {
    context.moveTo(shape.points[0].x * width, shape.points[0].y * height);
    for (const [ax, ay, bx, by, x, y] of outlineSegments(shape.points)) context.bezierCurveTo(ax * width, ay * height, bx * width, by * height, x * width, y * height);
    context.closePath();
  }
  if (graphic.shadow) castShadow(context, size);
  context.lineJoin = "round";
  if (!graphic.hollow) { context.fillStyle = graphic.color; context.fill(); context.shadowColor = "transparent"; }
  if (stroke) { context.lineWidth = stroke; context.strokeStyle = graphic.hollow ? graphic.color : graphic.outlineColor; context.stroke(); }
  return canvas;
}

/** Smallest box around visible pixels, or null when nothing is visible. */
export function visibleBox(data, width, height) {
  let left = width, top = height, right = -1, bottom = -1;
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
    if (data[(y * width + x) * 4 + 3] <= 8) continue;
    if (x < left) left = x;
    if (x > right) right = x;
    if (y < top) top = y;
    bottom = y;
  }
  return right < 0 ? null : { x: left, y: top, width: right - left + 1, height: bottom - top + 1 };
}

async function drawLogo(graphic) {
  const picture = new Image();
  picture.src = graphic.image;
  await picture.decode();
  const width = picture.naturalWidth, height = picture.naturalHeight;
  const canvas = canvasOf(width, height);
  const context = canvas.getContext("2d", { willReadFrequently: true });
  context.drawImage(picture, 0, 0);
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
  if (graphic.mode !== "original") {
    const alpha = silhouetteAlpha(pixels.data, canvas.width, canvas.height);
    const tint = graphic.mode === "silhouette" ? [1, 3, 5].map((at) => parseInt(graphic.color.slice(at, at + 2), 16)) : null;
    alpha.forEach((value, index) => {
      if (tint) pixels.data.set(tint, index * 4);
      pixels.data[index * 4 + 3] = value;
    });
    context.putImageData(pixels, 0, 0);
  }
  const box = visibleBox(pixels.data, canvas.width, canvas.height);
  if (!box) throw new Error("EMPTY_LOGO");
  const size = Math.max(box.width, box.height);
  const stroke = size * 0.004 * graphic.outline;
  const edge = Math.ceil(stroke + (graphic.shadow ? size * 0.12 : 0));
  const result = canvasOf(box.width + 2 * edge, box.height + 2 * edge);
  const target = result.getContext("2d");
  const place = (image, x = 0, y = 0) => target.drawImage(image, box.x, box.y, box.width, box.height, edge + x, edge + y, box.width, box.height);
  if (stroke) {
    // The outline is the logo's own shape, spread in every direction.
    for (let i = 0; i < 32; i += 1) place(canvas, Math.cos((i * Math.PI) / 16) * stroke, Math.sin((i * Math.PI) / 16) * stroke);
    target.globalCompositeOperation = "source-in";
    target.fillStyle = graphic.outlineColor;
    target.fillRect(0, 0, result.width, result.height);
    target.globalCompositeOperation = "source-over";
  }
  place(canvas);
  if (!graphic.shadow) return result;
  const shaded = canvasOf(result.width, result.height);
  const last = shaded.getContext("2d");
  castShadow(last, size);
  last.drawImage(result, 0, 0);
  return shaded;
}

export async function renderGraphic(graphic) {
  const canvas = await (graphic.kind === "text" ? drawText : graphic.kind === "shape" ? drawShape : drawLogo)(graphic);
  const blob = await new Promise((resolve, reject) => { canvas.toBlob((value) => (value ? resolve(value) : reject(new Error("RENDER_FAILED"))), "image/png"); });
  return { blob, width: canvas.width, height: canvas.height };
}

/** Reads a logo at a size that keeps projects light, transparency included. */
export async function readLogo(file) {
  const url = URL.createObjectURL(file);
  try {
    const picture = new Image();
    picture.src = url;
    await picture.decode();
    // An SVG can lack a size of its own.
    const width = picture.naturalWidth || 1024, height = picture.naturalHeight || 1024;
    const vector = file.type === "image/svg+xml";
    const scale = vector ? 1024 / Math.max(width, height) : Math.min(1, 1024 / Math.max(width, height));
    const canvas = canvasOf(width * scale, height * scale);
    canvas.getContext("2d").drawImage(picture, 0, 0, canvas.width, canvas.height);
    const light = canvas.toDataURL("image/webp", 0.92);
    return light.startsWith("data:image/webp") ? light : canvas.toDataURL("image/png");
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Keeps letters and lines the same size on screen when the picture changes size. */
export function keepScale(before, after, scale, frameAspect) {
  const perPixel = (picture) => getVisualOverlayContainBox(picture, frameAspect).widthPercent / picture.width;
  if (!before.width) return scale;
  const largest = 100 / getVisualOverlayContainBox(after, frameAspect).widthPercent;
  return Math.max(0.05, Math.min((scale * perPixel(before)) / perPixel(after), Math.max(1, Math.min(scale, largest))));
}

/** A graphic that was inside the frame stays inside when its picture grows. */
export function stayInside(before, after, transform, scale, frameAspect) {
  const room = (picture, size, side) => 50 - (getVisualOverlayContainBox(picture, frameAspect)[side] * size) / 2;
  const hold = (value, side) => {
    const limit = room(after, scale, side) - 2;
    const wasInside = !before.width || Math.abs(value) <= room(before, transform.scale, side) + 0.01;
    return wasInside ? Math.max(-Math.max(0, limit), Math.min(Math.max(0, limit), value)) : value;
  };
  return { x: hold(transform.x, "widthPercent"), y: hold(transform.y, "heightPercent") };
}

/** Center of a graphic placed at a side of the frame, in the editor's units. */
export function placeAt(picture, scale, frameAspect, column, row) {
  const box = getVisualOverlayContainBox(picture, frameAspect);
  const margin = 4;
  return {
    x: column * Math.max(0, 50 - margin - (box.widthPercent * scale) / 2),
    y: row * Math.max(0, 50 - margin * Math.min(1.8, frameAspect) - (box.heightPercent * scale) / 2),
  };
}

/** Where a new graphic goes, so it never makes the video longer. */
export function graphicSpan(currentTime, videoDuration, wanted = 5) {
  if (!videoDuration) return { start: 0, duration: wanted };
  const duration = Math.min(wanted, videoDuration);
  const start = Math.max(0, currentTime > videoDuration - 1 ? videoDuration - duration : currentTime);
  return { start, duration: Math.min(duration, videoDuration - start) };
}
