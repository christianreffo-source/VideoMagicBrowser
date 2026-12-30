import assert from "node:assert/strict";
import test from "node:test";
import { DIRECTOR_DEFAULTS, findGestures, gestureCurve, markCuts, planFilm, shotCamera } from "./directorPlan.js";

const RATIO = { id: "16:9", width: 16, height: 9 };
const aspect = 16 / 9;
const person = (x, hand = { x: x + 0.05, y: 0.6 }) => ({
  label: "person", pose: true, score: 0.9, centerX: x, edge: false,
  box: { xMin: x - 0.08, xMax: x + 0.08, yMin: 0.2, yMax: 0.95 }, face: { xMin: x - 0.03, xMax: x + 0.03, yMin: 0.2, yMax: 0.32 },
  anchor: { x, y: 0.38 }, limbs: [hand, null, null, null],
});
/** `at` returns the people and picture change at a time. */
function clip(duration, at, extra) {
  const samples = Array.from({ length: Math.round(duration * 8) + 1 }, (_, index) => ({ time: index / 8, change: 3, people: [], ...at(index / 8) }));
  return { clipId: "a", duration, samples, speech: null, sourceSize: { width: 1920, height: 1080 }, aspect, offset: 5, ...extra };
}
const punch = (time) => (t) => ({ people: [person(0.5, Math.abs(t - time) < 0.3 ? { x: 0.55 + 0.25 * (1 - Math.abs(t - time) / 0.3), y: 0.4 } : undefined)] });
const segment = { id: "a" };

test("a hard cut is a scene change, steady camera movement is not", () => {
  const cuts = (changes) => markCuts(changes.map((change, index) => ({ time: index, change, people: [] }))).flatMap(({ cut, time }) => (cut ? [time] : []));
  assert.deepEqual(cuts([0, 2, 3, 2, 60, 2, 3]), [4]);
  assert.deepEqual(cuts([0, 22, 24, 23, 25, 22]).slice(1), []);
});

test("a fast hand is a gesture; a person walking is not", () => {
  const moves = clip(6, punch(3));
  const found = findGestures(moves.samples, gestureCurve(moves.samples, aspect), 2);
  assert.equal(found.length, 1);
  assert.ok(Math.abs(found[0].time - 3) < 0.4);
  const walk = clip(6, (t) => ({ people: [person(0.2 + t * 0.1)] }));
  assert.deepEqual(findGestures(walk.samples, gestureCurve(walk.samples, aspect), 2), []);
});

test("shots cover the kept film in order, without overlaps, and split at scenes", () => {
  const film = clip(20, (t) => ({ people: [person(t < 9 ? 0.3 : 0.7)], change: t === 9 ? 70 : 3 }));
  const shots = planFilm([film]);
  assert.equal(shots[0].start, 0);
  assert.equal(shots.at(-1).end, 20);
  shots.slice(1).forEach((shot, index) => assert.equal(shot.start, shots[index].end));
  assert.ok(shots.some(({ start }) => start === 9));
  assert.ok(new Set(shots.map(({ framing }) => framing)).size > 1);
});

test("pauses go, a silent gesture inside a pause stays", () => {
  const speech = [{ start: 0.5, end: 3 }, { start: 7, end: 10 }];
  const total = (shots) => shots.reduce((sum, { start, end }) => sum + end - start, 0);
  const still = clip(10, () => ({ people: [person(0.5)] }), { speech });
  assert.ok(Math.abs(total(planFilm([still])) - 6.36) < 0.05);
  assert.equal(total(planFilm([still], { cutPauses: false })), 10);
  const gesture = clip(10, punch(5), { speech });
  assert.ok(planFilm([gesture]).some((shot) => shot.framing === "gesture" && shot.start < 5 && shot.end > 5));
});

test("a target length keeps the gestures and every clip", () => {
  const first = clip(30, punch(20));
  const second = { ...clip(20, () => ({ people: [] })), clipId: "b" };
  const kept = planFilm([first, second], { target: 15 }).filter(({ enabled }) => enabled);
  const total = kept.reduce((sum, { start, end }) => sum + end - start, 0);
  assert.ok(total <= 20 && total >= 8, String(total));
  assert.ok(kept.some(({ framing }) => framing === "gesture"));
  assert.deepEqual([...new Set(kept.map(({ clipId }) => clipId))], ["a", "b"]);
});

test("the camera stays inside the picture and holds the subject", () => {
  const film = clip(8, punch(4));
  for (const shot of planFilm([film])) {
    for (const framing of ["medium", "close", "gesture"]) {
      const camera = shotCamera({ ...shot, framing, gestureTime: 4 }, film, { ratio: RATIO, segment });
      for (const { x, y, width, height, time } of camera.cropKeyframes) {
        assert.ok(x >= -1e-9 && y >= -1e-9 && x + width <= 1 + 1e-9 && y + height <= 1 + 1e-9);
        assert.ok(width >= 1 / 1.7 - 1e-6);
        assert.ok(x < 0.47 && x + width > 0.53 && y < 0.24 && y + height > 0.32, "face in frame");
        assert.ok(time >= film.offset + shot.start - 1e-6 && time <= film.offset + shot.end + 1e-6);
      }
    }
  }
});

test("a vertical canvas follows the person even in a wide shot; no zoom means no camera", () => {
  const film = clip(6, () => ({ people: [person(0.8)] }));
  const [shot] = planFilm([film], { zoom: "none" });
  assert.equal(shot.framing, "wide");
  assert.equal(shotCamera(shot, film, { zoom: "none", ratio: RATIO, segment }), null);
  const vertical = shotCamera(shot, film, { zoom: "none", ratio: { id: "9:16", width: 9, height: 16 }, segment });
  const crop = vertical.cropKeyframes[0];
  assert.ok(crop.x < 0.77 && crop.x + crop.width > 0.83);
  assert.equal(DIRECTOR_DEFAULTS.target, 0);
});
