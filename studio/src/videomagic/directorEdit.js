// VideoMagic — applies a planned cut as one reviewed edit, with one undo.
// Pauses leave through the editor's own silence tool, so captions, music and
// overlays move with the picture; shots then split the clips that remain.
import { browserProjectFingerprint } from "../lib/browserEditPlan.js";
import { buildSilenceRemovalReview, canRemovePauses } from "../lib/silenceRemoval.js";
import { rebindMovedVisualGroup } from "../lib/visualAssociations.js";

const EPS = 1e-4;

export const canDirect = (clips, index) => canRemovePauses({ ...clips[index], smartFrame: undefined }, clips[index - 1]);

export function buildDirectorReview(snapshot, runtime, clipShots, cameraFor, rippleEditing) {
  let project = snapshot;
  let clips = runtime.visualSegments;
  const origins = {};
  const resolve = (origin) => (origins[origin.id] ? origins[origin.id] : origin);
  const shotsByClip = new Map(clipShots.map(({ clipId, shots }) => [clipId, shots.filter(({ enabled }) => enabled).sort((a, b) => a.start - b.start)]));
  const pieces = new Map(); // id of a remaining piece -> its first instant and the shots of its clip

  for (const { clipId } of clipShots) {
    const shots = shotsByClip.get(clipId);
    const index = clips.findIndex(({ id }) => id === clipId);
    const clip = clips[index];
    if (!clip) throw Object.assign(new Error(), { code: "pauseStale" });
    if (!shots.length) throw Object.assign(new Error(), { code: "vmDirectorEmptyClip" });
    const cuts = [];
    let cursor = 0;
    for (const shot of shots) {
      if (shot.start - cursor > EPS) cuts.push({ start: cursor, end: shot.start, enabled: true });
      cursor = shot.end;
    }
    if (clip.duration - cursor > EPS) cuts.push({ start: cursor, end: clip.duration, enabled: true });
    const plain = clips.map((item) => (item.id === clipId ? { ...item, smartFrame: undefined } : item));
    if (cuts.length) {
      const review = buildSilenceRemovalReview(project, { ...runtime, visualSegments: plain }, clipId, cuts, rippleEditing, { syncCaptions: true });
      const added = Object.entries(review.mediaOrigins).map(([id, origin]) => [id, resolve(origin)]);
      added.forEach(([id, origin]) => { origins[id] = origin; });
      project = review.project;
      const live = new Map(clips.map((item) => [item.id, item]));
      clips = project.visualSegments.map((item) => ({ ...(live.get(item.id) ?? live.get(origins[item.id]?.id)), ...item }));
    }
    const base = Number(clip.sourceStart) || 0;
    project.visualSegments.forEach((item) => {
      if (item.id === clipId || (origins[item.id]?.id === clipId && !pieces.has(item.id))) pieces.set(item.id, { from: (Number(item.sourceStart) || 0) - base, shots, source: clip });
    });
  }

  const next = structuredClone(project);
  next.visualSegments = next.visualSegments.flatMap((item) => {
    const piece = pieces.get(item.id);
    if (!piece) return [item];
    const to = piece.from + Number(item.duration);
    const parts = piece.shots.filter(({ start, end }) => start < to - EPS && end > piece.from + EPS);
    return parts.map((shot, index) => {
      const start = Math.max(shot.start, piece.from), end = index === parts.length - 1 ? to : Math.min(shot.end, to);
      const { smartFrame: _previous, ...rest } = item;
      const id = index ? crypto.randomUUID() : item.id;
      if (index) origins[id] = resolve({ kind: "clip", id: item.id });
      const camera = cameraFor(shot, piece.source);
      return { ...rest, id, sourceStart: (Number(item.sourceStart) || 0) + start - piece.from, sourceDuration: end - start, duration: end - start, ...(camera ? { smartFrame: camera } : {}) };
    });
  });
  next.captionSegments = (next.captionSegments || []).map((caption) => (caption.visualSegmentId ? rebindMovedVisualGroup([caption], next.visualSegments)[0] : caption));
  return {
    project: next, mediaOrigins: origins, hasChanges: true,
    fingerprint: browserProjectFingerprint(snapshot, rippleEditing, runtime.visualSegments, runtime),
    duration: next.visualSegments.reduce((sum, clip) => sum + clip.duration, 0),
    focusTime: 0, rows: [{ changed: true, index: 0, start: 0 }],
  };
}
