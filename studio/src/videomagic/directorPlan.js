// VideoMagic — turns an analysis of people, gestures, speech and scenes into a
// cut: which moments to keep, how long each shot lasts and how it is framed.
// Pure functions. Shot times are seconds from the start of the clip.
import { largestCrop } from "../lib/cameraPath.js";
import { normalizeSmartFrame } from "../lib/smartFrame.js";

const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const mean = (values) => values.reduce((sum, value) => sum + value, 0) / (values.length || 1);
const median = (values) => [...values].sort((a, b) => a - b)[values.length >> 1];

export const DIRECTOR_PACES = {
  calm: { shot: 8, minimum: 1.6, pause: 1.1, gestureEvery: 7 },
  normal: { shot: 5, minimum: 1.1, pause: 0.7, gestureEvery: 4 },
  fast: { shot: 3, minimum: 0.8, pause: 0.45, gestureEvery: 2.5 },
};
export const DIRECTOR_ZOOMS = { none: 1, gentle: 1.35, normal: 1.7, strong: 2.2 };
export const DIRECTOR_DEFAULTS = { pace: "normal", zoom: "normal", cutPauses: true, cutStill: true, target: 0 };
const MIN_PIECE = 0.2;

/** Marks scene changes: a single jump far above the motion before and after. */
export function markCuts(samples) {
  const recent = [];
  return samples.map((sample, index) => {
    const next = samples[index + 1]?.change ?? 0;
    const cut = index > 0 && sample.change > 18 && sample.change > 3 * mean(recent) + 8 && sample.change > 1.8 * next + 6;
    if (cut) recent.length = 0;
    else { recent.push(sample.change); if (recent.length > 6) recent.shift(); }
    return { ...sample, cut };
  });
}

const headHeight = (person) => (person.face ? person.face.yMax - person.face.yMin : (person.box.yMax - person.box.yMin) / 6);

/** Follows one person through the samples of a shot. */
export function followPerson(samples, first, aspect = 16 / 9) {
  let last = first;
  return samples.map(({ people }) => {
    const near = people
      .map((person) => ({ person, distance: Math.hypot((person.anchor.x - last.anchor.x) * aspect, person.anchor.y - last.anchor.y) }))
      .sort((a, b) => a.distance - b.distance)[0];
    if (!near || near.distance > Math.max(0.12, headHeight(last) * 1.6)) return null;
    last = near.person;
    return last;
  });
}

/** Fastest hand or foot, in head heights per second, relative to the torso. */
export function limbSpeed(before, after, seconds, aspect = 16 / 9) {
  if (!before || !after || seconds <= 0) return 0;
  const head = Math.max(0.03, (headHeight(before) + headHeight(after)) / 2);
  return Math.max(0, ...after.limbs.map((limb, index) => {
    const from = before.limbs[index];
    if (!limb || !from) return 0;
    const dx = (limb.x - after.anchor.x - from.x + before.anchor.x) * aspect;
    const dy = limb.y - after.anchor.y - from.y + before.anchor.y;
    return Math.hypot(dx, dy) / head / seconds;
  }));
}

/** Speed of the liveliest person at each sample, smoothed against jitter. */
export function gestureCurve(samples, aspect) {
  const raw = samples.map((sample, index) => {
    const before = samples[index - 1];
    if (!before || sample.cut) return { speed: 0 };
    return sample.people.reduce((best, person) => {
      const [match] = followPerson([before], person, aspect);
      const speed = limbSpeed(match, person, sample.time - before.time, aspect);
      return speed > best.speed && speed < 40 ? { speed, person } : best;
    }, { speed: 0 });
  });
  return raw.map((item, index) => ({ ...item, speed: mean([raw[index - 1]?.speed ?? item.speed, item.speed, item.speed, raw[index + 1]?.speed ?? item.speed]) }));
}

/** The gestures that stand out in this clip, strongest first when crowded. */
export function findGestures(samples, curve, every) {
  const speeds = curve.filter((_, index) => samples[index].people.length).map(({ speed }) => speed);
  if (!speeds.length) return [];
  const average = mean(speeds);
  const spread = Math.sqrt(mean(speeds.map((speed) => (speed - average) ** 2)));
  const threshold = Math.max(3, average + 0.9 * spread);
  const peaks = curve.map(({ speed, person }, index) => ({ speed, person, time: samples[index].time, index }))
    .filter(({ speed, person, index }) => person && speed >= threshold && speed >= (curve[index - 1]?.speed ?? 0) && speed >= (curve[index + 1]?.speed ?? 0))
    .sort((a, b) => b.speed - a.speed);
  const chosen = [];
  for (const peak of peaks) if (chosen.every((other) => Math.abs(other.time - peak.time) >= every)) chosen.push(peak);
  return chosen.sort((a, b) => a.time - b.time);
}

function removedRanges({ duration, samples, speech, curve }, gestures, options, pace) {
  const removed = [];
  const talking = speech?.some(({ start, end }) => end - start >= 0.1);
  if (talking && options.cutPauses) {
    let end = 0;
    for (const range of [...speech, { start: duration, end: duration }]) {
      const from = end + (end > 0 ? 0.18 : 0), to = range.start - (range.start < duration ? 0.18 : 0);
      // A silent gesture is content, not a pause.
      if (to - from >= pace.pause && !gestures.some(({ time }) => time > from && time < to)) removed.push({ start: from, end: to });
      end = range.end;
    }
  } else if (!talking && options.cutStill) {
    let from = null;
    samples.forEach(({ time, change, cut }, index) => {
      const still = !cut && change < 1 && curve[index].speed < 0.8;
      if (still) from ??= time;
      if (from !== null && (!still || index === samples.length - 1)) {
        if (time - from >= 3) removed.push({ start: from + 0.8, end: time - 0.4 });
        from = null;
      }
    });
    if (removed.reduce((sum, range) => sum + range.end - range.start, 0) > duration * 0.85) return [];
  }
  return removed;
}

function keptRanges(duration, removed) {
  const kept = [];
  let cursor = 0;
  for (const { start, end } of removed) {
    if (start - cursor >= MIN_PIECE) kept.push({ start: cursor, end: start });
    cursor = end;
  }
  if (duration - cursor >= MIN_PIECE) kept.push({ start: cursor, end: duration });
  return kept;
}

/** Splits a range at the quietest points near an even division. */
function divide(start, end, pace, speech) {
  const count = Math.ceil((end - start) / pace.shot - 0.25);
  if (count < 2) return [{ start, end }];
  const step = (end - start) / count;
  const breaks = (speech ?? []).slice(1).map((range, index) => (speech[index].end + range.start) / 2);
  const edges = [start];
  for (let i = 1; i < count; i += 1) {
    const ideal = start + step * i;
    const near = breaks.filter((time) => Math.abs(time - ideal) < step * 0.35).sort((a, b) => Math.abs(a - ideal) - Math.abs(b - ideal))[0];
    const at = near ?? ideal;
    if (at - edges.at(-1) >= pace.minimum && end - at >= pace.minimum) edges.push(at);
  }
  return edges.map((from, index) => ({ start: from, end: edges[index + 1] ?? end }));
}

const inside = (samples, { start, end }) => {
  const found = samples.filter(({ time }) => time >= start - 1e-6 && time <= end + 1e-6);
  return found.length ? found : [samples.reduce((a, b) => (Math.abs(b.time - start) < Math.abs(a.time - start) ? b : a))];
};

/** People visible for most of the shot, left to right. */
function cast(samples, aspect) {
  const reference = samples.reduce((best, sample) => (sample.people.length > best.people.length ? sample : best), samples[0]);
  return reference.people
    .map((person) => ({ person, track: followPerson(samples, person, aspect) }))
    .filter(({ track }) => track.filter(Boolean).length >= samples.length * 0.5)
    .sort((a, b) => a.person.centerX - b.person.centerX);
}

function choosePhrase(speech, shot) {
  if (!speech?.length) return null;
  const middle = (shot.start + shot.end) / 2;
  return speech.reduce((best, range, index) => {
    const distance = middle < range.start ? range.start - middle : middle > range.end ? middle - range.end : 0;
    return distance < best.distance ? { index, distance } : best;
  }, { index: 0, distance: Infinity }).index;
}

/** Drops the least interesting moments until the clip fits. */
function fit(shots, target) {
  const total = () => shots.filter(({ enabled }) => enabled).reduce((sum, { start, end }) => sum + end - start, 0);
  if (!target || total() <= target) return shots;
  // Speech leaves by whole phrases; a sentence is never cut in half.
  const units = new Map();
  shots.forEach((shot, index) => {
    const key = shot.phrase == null ? `shot-${index}` : `phrase-${shot.clipId}-${shot.phrase}`;
    units.set(key, [...(units.get(key) ?? []), shot]);
  });
  const ranked = [...units.values()].sort((a, b) => mean(a.map(({ score }) => score)) - mean(b.map(({ score }) => score)));
  for (const unit of ranked) {
    if (total() <= target * 1.05) break;
    const length = unit.reduce((sum, { start, end }) => sum + end - start, 0);
    if (total() - length < Math.min(target * 0.6, 3)) continue;
    // Every clip stays represented.
    if (!shots.some((shot) => shot.enabled && shot.clipId === unit[0].clipId && !unit.includes(shot))) continue;
    unit.forEach((shot) => { shot.enabled = false; });
  }
  return shots;
}

function planClip(analysis, options) {
  const pace = DIRECTOR_PACES[options.pace];
  const { duration, aspect, speech, clipId } = analysis;
  const samples = markCuts(analysis.samples);
  const curve = gestureCurve(samples, aspect);
  const gestures = findGestures(samples, curve, pace.gestureEvery);
  const removed = removedRanges({ duration, samples, speech, curve }, gestures, options, pace);
  const cuts = samples.filter(({ cut }) => cut).map(({ time }) => time);
  const shots = [];
  for (const range of keptRanges(duration, removed)) {
    const edges = [range.start, ...cuts.filter((time) => time > range.start + MIN_PIECE && time < range.end - MIN_PIECE), range.end];
    for (let i = 0; i + 1 < edges.length; i += 1) {
      const scene = { start: edges[i], end: edges[i + 1] };
      let cursor = scene.start;
      const push = (start, end, extra) => {
        for (const part of extra ? [{ start, end }] : divide(start, end, pace, speech)) shots.push({ ...part, newScene: part.start === scene.start && (i > 0 || cuts.includes(part.start)), ...extra });
      };
      for (const gesture of options.zoom === "none" ? [] : gestures) {
        if (gesture.time < scene.start + 0.1 || gesture.time > scene.end - 0.1) continue;
        let start = Math.max(cursor, gesture.time - 0.5);
        if (start - cursor < pace.minimum) start = cursor;
        let end = Math.min(scene.end, gesture.time + 1.1);
        if (scene.end - end < pace.minimum) end = scene.end;
        if (end - start < 0.6 || end - start > 4.5) continue;
        if (start > cursor) push(cursor, start);
        push(start, end, { gesture });
        cursor = end;
      }
      if (scene.end > cursor) push(cursor, scene.end);
    }
  }
  let step = 0, turn = 0;
  const cycle = ["medium", "wide", "close", "medium", "wide"];
  return shots.map((shot, index) => {
    const frames = inside(samples, shot);
    const people = cast(frames, aspect);
    let framing = "wide", person = 0;
    if (options.zoom !== "none" && people.length) {
      if (shot.gesture) framing = "gesture";
      else if (index > 0 && !shot.newScene) framing = cycle[step++ % cycle.length];
      else step = 0;
      if (shot.gesture) {
        person = people.reduce((best, { person: who }, i) => (Math.abs(who.centerX - shot.gesture.person.centerX) < Math.abs(people[best].person.centerX - shot.gesture.person.centerX) ? i : best), 0);
      } else if (framing !== "wide") person = turn++ % people.length;
    }
    const speeds = curve.filter((_, i) => samples[i].time >= shot.start && samples[i].time <= shot.end).map(({ speed }) => speed);
    const phrase = choosePhrase(speech, shot);
    return {
      id: `${clipId}-${index}`, clipId, start: shot.start, end: shot.end, framing, person, people: people.length, phrase,
      gestureTime: shot.gesture?.time ?? null, enabled: true,
      score: (shot.gesture ? 2 : 0) + Math.min(1.5, mean(speeds) / 4) + (people.length ? 0.5 : 0) + Math.min(0.5, mean(frames.map(({ change }) => change)) / 12),
    };
  });
}

/** The whole timeline: `target` seconds are shared by all the clips. */
export function planFilm(analyses, settings = {}) {
  const options = { ...DIRECTOR_DEFAULTS, ...settings };
  return fit(analyses.flatMap((analysis) => planClip(analysis, options)), options.target);
}

function headroom(person, height) {
  const face = person.face ?? { yMin: person.box.yMin, yMax: person.box.yMin + headHeight(person) };
  const middle = (face.yMin + face.yMax) / 2;
  return Math.min(middle + height * 0.14, face.yMin + height * 0.42);
}

/** Camera path of one shot, as the editor's own framing record, or null. */
export function shotCamera(shot, analysis, { zoom = "normal", ratio, segment }) {
  const maximum = DIRECTOR_ZOOMS[zoom];
  const { sourceSize, aspect, offset } = analysis;
  const base = largestCrop(sourceSize, ratio);
  const samples = inside(analysis.samples, shot);
  const people = cast(samples, aspect);
  const chosen = people[Math.min(shot.person, people.length - 1)];
  const covers = base.width > 0.999 && base.height > 0.999;
  if (!chosen && covers) return null;
  if (shot.framing === "wide" && covers) return null;

  let last = chosen?.track.find(Boolean);
  const track = samples.map((_, index) => { last = chosen?.track[index] ?? last; return last; });
  const head = chosen ? median(track.map(headHeight)) : 1;
  const scaleFor = (crops) => clamp((head * crops) / base.height, 1 / maximum, 1);
  const medium = scaleFor(5.2);
  let scale = { wide: 1, medium, close: scaleFor(3) }[shot.framing] ?? medium;
  let focus = null;
  if (shot.framing === "gesture") {
    // Keep the head and the moving hands and feet inside the picture.
    const near = track.filter((_, index) => Math.abs(samples[index].time - (shot.gestureTime ?? shot.start)) <= 0.7);
    const points = near.flatMap((person) => [...person.limbs.filter(Boolean), { x: person.anchor.x, y: headroom(person, 0) - head * 0.6 }]);
    if (points.length) {
      const xs = points.map(({ x }) => x), ys = points.map(({ y }) => y);
      const pad = head * 0.7;
      const box = { xMin: Math.min(...xs) - pad / aspect, xMax: Math.max(...xs) + pad / aspect, yMin: Math.min(...ys) - pad, yMax: Math.max(...ys) + pad };
      scale = clamp(Math.max((box.xMax - box.xMin) / base.width, (box.yMax - box.yMin) / base.height), 1 / maximum, 1);
      focus = { x: (box.xMin + box.xMax) / 2, y: (box.yMin + box.yMax) / 2 };
    }
  }
  const cropAt = (center, size) => {
    const width = base.width * size, height = base.height * size;
    return { x: clamp(center.x - width / 2, 0, 1 - width), y: clamp(center.y - height / 2, 0, 1 - height), width, height };
  };
  const height = base.height * scale;
  const centers = track.map((person) => (person ? { x: person.centerX, y: headroom(person, height) } : { x: 0.5, y: 0.5 }));
  const smooth = centers.map((_, index) => {
    let x = 0, y = 0, total = 0;
    centers.forEach((center, other) => {
      const distance = Math.abs(samples[other].time - samples[index].time) / 0.8;
      if (distance >= 1) return;
      const weight = (1 - distance * distance) ** 2;
      x += center.x * weight; y += center.y * weight; total += weight;
    });
    return { x: x / total, y: y / total };
  });
  // A tripod looks better than a camera that trembles: follow real movement only.
  const steady = { x: median(centers.map(({ x }) => x)), y: median(centers.map(({ y }) => y)) };
  const moves = smooth.some(({ x, y }) => Math.abs(x - steady.x) > base.width * scale * 0.09 || Math.abs(y - steady.y) > height * 0.12);
  const centerAt = (index) => focus ?? (moves ? smooth[index] : steady);

  let frames;
  if (focus) {
    // Start wider, then move in as the gesture begins.
    const from = Math.min(1, Math.max(scale * 1.28, medium));
    const wideHeight = base.height * from;
    const opening = { x: steady.x, y: median(track.map((person) => headroom(person, wideHeight))) };
    const arrive = clamp((shot.gestureTime ?? shot.start + 0.5) - 0.05, shot.start + 0.15, shot.end);
    const leave = Math.max(shot.start, arrive - 0.4);
    frames = [0, 0.15, 0.5, 0.85, 1].map((part, _, all) => {
      const eased = part * part * (3 - 2 * part);
      return { time: leave + (arrive - leave) * (part / all.at(-1)), ...cropAt({ x: opening.x + (focus.x - opening.x) * eased, y: opening.y + (focus.y - opening.y) * eased }, from + (scale - from) * eased) };
    });
    if (leave > shot.start) frames.unshift({ ...frames[0], time: shot.start });
  } else if (moves) {
    frames = samples.flatMap(({ time }, index) => (index % 3 && index !== samples.length - 1 ? [] : [{ time, ...cropAt(centerAt(index), scale) }]));
  } else {
    frames = [{ time: shot.start, ...cropAt(steady, scale) }];
    // A slow push keeps longer static shots alive.
    if (chosen && scale < 1 && shot.end - shot.start > 2.5) frames.push({ time: shot.end, ...cropAt(steady, Math.max(1 / maximum, scale * 0.94)) });
  }
  return normalizeSmartFrame({
    enabled: true, version: 3, targetRatio: ratio.id, presentation: "adaptive",
    settings: { mode: "camera", action: "follow", motion: "smooth", maxZoom: Math.min(2, maximum) },
    sourceSize,
    sourceSignature: { assetId: segment.assetId || segment.id, sourceStart: offset + shot.start, sourceDuration: shot.end - shot.start, playbackRate: 1 },
    analysisTrack: chosen ? { sourceSize, modelRevision: "pose-landmarker-lite-1", runtimeBackend: "wasm",
      samples: samples.map(({ time }, index) => ({ time: offset + time, source: "pose", state: chosen.track[index] ? "tracked" : "lost", subject: chosen.track[index] })) } : null,
    cropKeyframes: frames.map((frame) => ({ ...frame, time: offset + frame.time, state: "tracked", confidence: 1 })),
  });
}
