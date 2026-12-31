import assert from "node:assert/strict";
import test from "node:test";
import { VIDEOMAGIC_COPY } from "./copy.js";
import { GRAPHIC_SHAPES, graphicSpan, keepScale, placeAt, stayInside, visibleBox } from "./graphics.js";

test("a new graphic starts at the playhead and never lengthens the video", () => {
  assert.deepEqual(graphicSpan(2, 20), { start: 2, duration: 5 });
  assert.deepEqual(graphicSpan(17, 20), { start: 17, duration: 3 });
  assert.deepEqual(graphicSpan(20, 20), { start: 15, duration: 5 });
  assert.deepEqual(graphicSpan(0, 3), { start: 0, duration: 3 });
  assert.deepEqual(graphicSpan(4, 0), { start: 0, duration: 5 });
});

test("editing the text keeps the letters at the same size, within the frame", () => {
  const aspect = 16 / 9;
  const scale = keepScale({ width: 800, height: 200 }, { width: 1000, height: 200 }, 0.4, aspect);
  assert.ok(Math.abs(scale - 0.5) < 1e-9);
  assert.equal(keepScale({ width: 400, height: 200 }, { width: 2400, height: 200 }, 0.8, aspect), 1);
});

test("positions keep the whole graphic inside the frame", () => {
  const logo = { width: 300, height: 300 };
  for (const aspect of [16 / 9, 9 / 16, 1]) for (const column of [-1, 0, 1]) for (const row of [-1, 0, 1]) {
    const { x, y } = placeAt(logo, 0.25, aspect, column, row);
    const half = 12.5 * Math.min(1, 1 / aspect), halfHeight = 12.5 * Math.min(1, aspect);
    assert.ok(Math.abs(x) + half <= 50 && Math.abs(y) + halfHeight <= 50);
    assert.equal(Math.sign(x), column);
  }
});

test("a taller text moves in instead of leaving the frame; one placed outside stays there", () => {
  const before = { width: 1000, height: 200 }, after = { width: 1000, height: 400 };
  const { y } = stayInside(before, after, { x: 0, y: 38, scale: 0.7 }, 0.7, 1);
  assert.ok(y + (40 * 0.7) / 2 <= 50 && y > 30);
  assert.equal(stayInside(before, after, { x: 0, y: 48, scale: 0.7 }, 0.7, 1).y, 48);
});

test("a logo is trimmed to what is visible", () => {
  const data = new Uint8ClampedArray(5 * 4 * 4);
  for (const [x, y] of [[1, 1], [3, 2]]) data[(y * 5 + x) * 4 + 3] = 255;
  assert.deepEqual(visibleBox(data, 5, 4), { x: 1, y: 1, width: 3, height: 2 });
  assert.equal(visibleBox(new Uint8ClampedArray(16), 2, 2), null);
});

test("both languages name every shape and have the same texts", () => {
  for (const { id } of GRAPHIC_SHAPES) for (const copy of Object.values(VIDEOMAGIC_COPY)) assert.ok(copy[`vmShape_${id}`], id);
  assert.deepEqual(Object.keys(VIDEOMAGIC_COPY.it).sort(), Object.keys(VIDEOMAGIC_COPY.en).sort());
});
