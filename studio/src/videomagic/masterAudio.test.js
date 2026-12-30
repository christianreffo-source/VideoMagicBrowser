import assert from "node:assert/strict";
import test from "node:test";
import { duckMusic, integratedLoudness, limitPeaks, normalizeLoudness } from "./masterAudio.js";

const RATE = 48_000;
const sine = (seconds, amplitude, hz = 997, active = () => true) => Float32Array.from(
  { length: seconds * RATE }, (_, i) => (active(i / RATE) ? amplitude * Math.sin((2 * Math.PI * hz * i) / RATE) : 0),
);
const rms = (data, from, to) => {
  let sum = 0;
  for (let i = from * RATE; i < to * RATE; i += 1) sum += data[i] ** 2;
  return Math.sqrt(sum / ((to - from) * RATE));
};

test("loudness meter matches the BS.1770 reference tone", () => {
  // EBU Tech 3341: stereo 997 Hz sine at -23 dBFS reads -23 LUFS.
  const tone = sine(5, 10 ** (-23 / 20));
  assert.ok(Math.abs(integratedLoudness([tone, tone]) + 23) < 0.1);
  assert.equal(integratedLoudness([new Float32Array(RATE)]), -Infinity);
});

test("normalizes quiet and loud mixes to -14 LUFS without clipping", () => {
  for (const amplitude of [0.02, 0.9]) {
    const channels = [sine(4, amplitude), sine(4, amplitude)];
    const { after } = normalizeLoudness(channels);
    assert.ok(Math.abs(after + 14) < 0.3, `${amplitude}: ${after}`);
    assert.ok(channels[0].reduce((m, v) => Math.max(m, Math.abs(v)), 0) <= 0.8415);
  }
});

test("limiter holds the ceiling on a sudden peak and leaves the rest alone", () => {
  const data = sine(1, 0.1);
  data[RATE / 2] = 1.6;
  const original = data.slice();
  limitPeaks([data], RATE, 0.8);
  assert.ok(data.reduce((m, v) => Math.max(m, Math.abs(v)), 0) <= 0.8001);
  assert.equal(data[100], original[100]);
});

test("music drops under speech and recovers afterwards", () => {
  const voice = sine(6, 0.3, 220, (t) => t > 2 && t < 4);
  const music = sine(6, 0.3, 440);
  duckMusic([music], [voice]);
  const open = rms(music, 0, 1);
  const during = rms(music, 2.5, 3.5);
  assert.ok(Math.abs(20 * Math.log10(during / open) + 12) < 0.5);
  assert.ok(rms(music, 5, 6) / open > 0.98);
});
