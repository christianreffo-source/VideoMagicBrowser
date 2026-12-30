// VideoMagic — one-click Instagram delivery.
import { buildFullFrameRecord } from "../lib/smartFrame.js";

export const INSTAGRAM_FORMATS = Object.freeze([
  { id: "reel", ratioId: "9:16", width: 1080, height: 1920, labelKey: "vmInstagramReel" },
  { id: "portrait", ratioId: "4:5", width: 1080, height: 1350, labelKey: "vmInstagramPortrait" },
  { id: "square", ratioId: "1:1", width: 1080, height: 1080, labelKey: "vmInstagramSquare" },
]);

// Instagram always re-encodes. A clean 1080p H.264 file at 8 Mbps with a 2 s
// closed GOP survives that pass well, while larger files only upload slower.
export const INSTAGRAM_SETTINGS = Object.freeze({
  mediaType: "video",
  resolution: "1080",
  frameRate: 30,
  codec: "h264",
  bitrateMode: "custom",
  customVideoBitsPerSecond: 8_000_000,
  audioBitsPerSecond: 128_000,
  keyFrameInterval: 2,
  normalizeLoudness: true,
  duckMusic: true,
});

/** The Instagram format the current settings match, if any. */
export function activeInstagramFormat(settings, ratioId) {
  const encoded = ["mediaType", "resolution", "codec", "bitrateMode", "customVideoBitsPerSecond", "audioBitsPerSecond"]
    .every((key) => settings[key] === INSTAGRAM_SETTINGS[key]);
  return encoded ? INSTAGRAM_FORMATS.find((format) => format.ratioId === ratioId) ?? null : null;
}

/**
 * Frames clips for a new canvas. "blur" shows the whole picture over a blurred
 * copy (the editor's own full-frame mode, so preview and export agree);
 * "crop" fills the canvas. Framing the user tracked by hand is left alone.
 */
export function frameSegmentsForCanvas(segments, ratio, framing) {
  return segments.map((segment) => {
    const tracked = segment.smartFrame && segment.smartFrame.settings?.fullFrame !== true;
    if (tracked || !segment.src) return segment;
    const { smartFrame: _previous, ...rest } = segment;
    if (rest.fitMode) rest.fitMode = framing === "crop" ? "cover" : "contain";
    const aspect = Number(segment.width) / Number(segment.height);
    const matches = Math.abs(aspect / (ratio.width / ratio.height) - 1) < 0.02;
    if (framing !== "blur" || !(aspect > 0) || matches) return rest;
    return { ...rest, smartFrame: buildFullFrameRecord(rest, ratio.id, {}) };
  });
}
