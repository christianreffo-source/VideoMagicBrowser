import { useEffect, useMemo, useRef, useState } from "react";
import { browserProjectFingerprint } from "../lib/browserEditPlan.js";
import { analyzeForDirector } from "./directorAnalysis.js";
import { buildDirectorReview, canDirect } from "./directorEdit.js";
import { DIRECTOR_DEFAULTS, planFilm, shotCamera } from "./directorPlan.js";

const idle = { running: false, progress: 0 };

export function useDirector(options) {
  const { visualSegments, locked, projectVersion } = options;
  const [settings, setSettings] = useState(DIRECTOR_DEFAULTS);
  const [job, setJob] = useState(idle);
  const [draft, setDraft] = useState(null);
  const [error, setError] = useState("");
  const abortRef = useRef(null);
  const latest = useRef(options);
  useEffect(() => { latest.current = options; });
  useEffect(() => () => abortRef.current?.abort(), []);
  const clips = useMemo(() => visualSegments.filter((_, index) => canDirect(visualSegments, index)), [visualSegments]);
  const stale = Boolean(draft && draft.version !== projectVersion);

  const cancel = () => { abortRef.current?.abort(); abortRef.current = null; setJob(idle); };
  const run = async () => {
    if (abortRef.current || locked || !clips.length) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setError(""); setDraft(null); setJob({ running: true, progress: 0 });
    const runtime = options.getRuntime();
    const fingerprint = browserProjectFingerprint(options.getSnapshot(), false, runtime.visualSegments, runtime);
    const total = clips.reduce((sum, { duration }) => sum + duration, 0);
    try {
      const analyses = [];
      let done = 0;
      for (const clip of clips) {
        analyses.push(await analyzeForDirector(clip, {
          language: options.language, signal: controller.signal,
          onProgress: (value) => { if (!controller.signal.aborted) setJob({ running: true, progress: (done + clip.duration * value) / total }); },
        }));
        done += clip.duration;
      }
      controller.signal.throwIfAborted();
      setDraft({ analyses, fingerprint, version: projectVersion, shots: planFilm(analyses, settings) });
    } catch (failure) {
      if (!controller.signal.aborted) { console.warn("Director failed", failure); setError("vmDirectorFailed"); }
    } finally {
      if (abortRef.current === controller) { abortRef.current = null; setJob(idle); }
    }
  };
  // New settings only need a new plan: the video is not watched again.
  const change = (patch) => {
    const next = { ...settings, ...patch };
    setSettings(next); setError("");
    if (draft) setDraft({ ...draft, shots: planFilm(draft.analyses, next) });
  };
  const editShot = (id, patch) => { setError(""); setDraft((current) => ({ ...current, shots: current.shots.map((shot) => (shot.id === id ? { ...shot, ...patch } : shot)) })); };
  const apply = () => {
    if (!draft || job.running) return;
    const current = latest.current;
    const snapshot = current.getSnapshot(), runtime = current.getRuntime();
    if (browserProjectFingerprint(snapshot, false, runtime.visualSegments, runtime) !== draft.fingerprint) { setError("vmDirectorStale"); return; }
    try {
      const analysisOf = new Map(draft.analyses.map((analysis) => [analysis.clipId, analysis]));
      const review = buildDirectorReview(snapshot, runtime,
        draft.analyses.map(({ clipId }) => ({ clipId, shots: draft.shots.filter((shot) => shot.clipId === clipId) })),
        (shot, segment) => shotCamera(shot, analysisOf.get(shot.clipId), { zoom: settings.zoom, ratio: current.ratio, segment }),
        current.rippleEditing);
      current.applyReview(review, current.t("vmDirectorDone"));
      setDraft(null); setError("");
    } catch (failure) {
      console.warn("Director edit failed", failure);
      setError(failure.code === "cutShortCaption" || /^(pause|vmDirector)/.test(failure.code) ? failure.code : "vmDirectorFailed");
    }
  };
  const startOf = (clipId) => {
    let start = 0;
    for (const clip of visualSegments) { if (clip.id === clipId) return start; start += clip.duration; }
    return 0;
  };
  return {
    settings, change, job, draft, stale, error, run, cancel, apply, editShot, locked, startOf,
    hasVideo: visualSegments.some(({ type }) => type === "video"), clipCount: clips.length, skipped: visualSegments.length - clips.length,
    show: (shot) => { if (!stale) options.seekTo(startOf(shot.clipId) + shot.start, { pause: true }); },
  };
}
