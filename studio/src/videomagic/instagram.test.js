import assert from "node:assert/strict";
import test from "node:test";
import { getExportVideoEncoderConfig, normalizeExportSettings } from "../lib/exportSettings.js";
import { activeInstagramFormat, frameSegmentsForCanvas, INSTAGRAM_FORMATS, INSTAGRAM_SETTINGS } from "./instagram.js";

const RATIOS = { "9:16": { id: "9:16", width: 720, height: 1280 }, "4:5": { id: "4:5", width: 1080, height: 1350 }, "1:1": { id: "1:1", width: 1080, height: 1080 } };

test("the preset survives settings normalization and yields Instagram sizes", () => {
  const settings = normalizeExportSettings(INSTAGRAM_SETTINGS);
  assert.equal(settings.normalizeLoudness, true);
  assert.equal(settings.duckMusic, true);
  for (const format of INSTAGRAM_FORMATS) {
    const config = getExportVideoEncoderConfig(settings, RATIOS[format.ratioId]);
    assert.deepEqual([config.width, config.height, config.bitrate], [format.width, format.height, 8_000_000]);
    assert.equal(activeInstagramFormat(settings, format.ratioId), format);
  }
  assert.equal(activeInstagramFormat(settings, "16:9"), null);
  assert.equal(normalizeExportSettings({}).normalizeLoudness, false);
});

test("framing blurs only what does not fit and keeps manual tracking", () => {
  const wide = { id: "a", src: "x", width: 1920, height: 1080, duration: 3 };
  const tall = { id: "b", src: "y", width: 1080, height: 1920, duration: 3 };
  const manual = { ...wide, id: "c", smartFrame: { presentation: "crop", settings: {} } };
  const framed = frameSegmentsForCanvas([wide, tall, manual], RATIOS["9:16"], "blur");
  assert.equal(framed[0].smartFrame.presentation, "safe-contain");
  assert.equal(framed[1].smartFrame, undefined);
  assert.equal(framed[2], manual);
  assert.equal(frameSegmentsForCanvas(framed, RATIOS["9:16"], "crop")[0].smartFrame, undefined);
});
