import assert from "node:assert/strict";
import test from "node:test";
import { gradeFromStats, measureFrames } from "./autoColor.js";
import { DEFAULT_TONE, toneCurve, whiteBalanceGains } from "./colorPipeline.js";
import { isColorGradeNeutral, normalizeColorGrade } from "../lib/colorGrade.js";

// A synthetic scene: a full grey ramp with some moderately colored pixels.
function scene(transform) {
  const data = new Uint8ClampedArray(4096 * 4);
  for (let i = 0; i < 4096; i += 1) {
    const v = 0.03 + (0.92 * (i % 256)) / 255;
    const rgb = i % 5 === 0 ? [v, v * 0.6, v * 0.45] : [v, v, v];
    transform(rgb).forEach((c, k) => { data[i * 4 + k] = c * 255; });
    data[i * 4 + 3] = 255;
  }
  return data;
}
const apply = (data, grade) => {
  const gains = whiteBalanceGains(grade.temperature, grade.tint);
  return data.map((v, i) => (i % 4 === 3 ? v
    : toneCurve(Math.min(1, (v / 255) * gains[i % 4]), grade.tone, null, i % 4) * 255));
};

test("neutral tone is the identity and every curve is monotonic", () => {
  for (const x of [0, 0.1, 0.5, 0.9, 1]) assert.ok(Math.abs(toneCurve(x, DEFAULT_TONE, null, 0) - x) < 1e-9);
  for (const key of Object.keys(DEFAULT_TONE)) {
    for (const amount of [-100, -50, 50, 100]) {
      let last = -1;
      for (let i = 0; i <= 200; i += 1) {
        const y = toneCurve(i / 200, { ...DEFAULT_TONE, [key]: amount }, null, 0);
        assert.ok(y >= last - 1e-9, `${key} ${amount} reverses at ${i / 200}`);
        last = y;
      }
    }
  }
});

test("old projects without tone stay neutral", () => {
  assert.ok(isColorGradeNeutral({}));
  assert.deepEqual(normalizeColorGrade({ temperature: 5 }).tone, { ...DEFAULT_TONE });
  assert.ok(!isColorGradeNeutral({ tone: { exposure: 5 } }));
});

test("auto correction brightens dark and tames bright footage", () => {
  const dark = scene((rgb) => rgb.map((c) => c * 0.3));
  const before = measureFrames([dark]);
  const after = measureFrames([apply(dark, gradeFromStats(before))]);
  assert.ok(after.p50 > before.p50 + 0.12, `${before.p50} -> ${after.p50}`);
  const bright = scene((rgb) => rgb.map((c) => Math.min(1, 0.45 + c * 0.6)));
  const hot = measureFrames([bright]);
  const tamed = measureFrames([apply(bright, gradeFromStats(hot))]);
  assert.ok(tamed.p50 < hot.p50 - 0.08, `${hot.p50} -> ${tamed.p50}`);
});

test("auto white balance removes most of a cast, in both directions", () => {
  for (const cast of [[0.82, 1, 1.18], [1.15, 1, 0.8], [0.92, 1.08, 0.92]]) {
    const data = scene((rgb) => rgb.map((c, i) => Math.min(1, c * 0.8 * cast[i])));
    const error = ([r, g, b]) => Math.max(r, g, b) - Math.min(r, g, b);
    const before = measureFrames([data]);
    const after = measureFrames([apply(data, gradeFromStats(before))]);
    assert.ok(error(after.neutral) < error(before.neutral) * 0.5, `${cast}: ${before.neutral} -> ${after.neutral}`);
  }
});

test("a balanced image is barely touched and strength scales the move", () => {
  const stats = measureFrames([scene((rgb) => rgb)]);
  const grade = gradeFromStats(stats);
  assert.ok(Math.abs(grade.temperature) <= 6 && Math.abs(grade.tint) <= 6, JSON.stringify(grade));
  assert.ok(Math.abs(grade.tone.exposure) <= 15, JSON.stringify(grade));
  assert.ok(isColorGradeNeutral(gradeFromStats(stats, 0)));
});
