import assert from "node:assert/strict";
import test from "node:test";
import { curveMiddle, isAdvancedMask, MASK_SHAPES, maskPoints, outlinePath, outlineSegments, silhouetteAlpha } from "./masks.js";

test("shapes are valid closed outlines inside their box", () => {
  for (const { id, points } of MASK_SHAPES) {
    assert.ok(points.length >= 3, id);
    for (const { x, y } of points) assert.ok(x >= 0 && x <= 1 && y >= 0 && y <= 1.001, `${id} ${x},${y}`);
    const segments = outlineSegments(points);
    assert.deepEqual(segments.at(-1).slice(4), [points[0].x, points[0].y]);
    assert.match(outlinePath(points, 100, 50), /^M.*Z$/);
  }
});

test("corners stay sharp and smooth points are rounded", () => {
  const square = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([x, y]) => ({ x, y, c: true }));
  assert.deepEqual(outlineSegments(square)[0], [0, 0, 1, 0, 1, 0]);
  assert.deepEqual(curveMiddle(square, 0), { x: 0.5, y: 0 });
  const smooth = square.map(({ x, y }) => ({ x, y }));
  assert.ok(curveMiddle(smooth, 0).y < 0);
});

test("incomplete free-form masks fall back to a usable shape", () => {
  assert.equal(maskPoints({ points: [{ x: 0, y: 0 }] }), MASK_SHAPES[0].points);
  assert.ok(isAdvancedMask({ type: "text" }) && !isAdvancedMask({ type: "circle" }) && !isAdvancedMask());
});

test("silhouettes come from transparency or from contrast with the border", () => {
  const picture = (inside, outside) => new Uint8ClampedArray(Array.from({ length: 25 }, (_, i) => ([6, 7, 8, 11, 12, 13, 16, 17, 18].includes(i) ? inside : outside)).flat());
  const check = (data) => { const a = silhouetteAlpha(data, 5, 5); assert.equal(a[12], 255); assert.equal(a[0], 0); };
  check(picture([10, 10, 10, 255], [255, 255, 255, 255]));
  check(picture([255, 255, 255, 255], [0, 0, 0, 255]));
  check(picture([90, 90, 90, 255], [90, 90, 90, 0]));
});
