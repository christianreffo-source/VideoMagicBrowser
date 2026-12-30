// VideoMagic — one pass over a clip: people and movement from the picture,
// speech from the sound. Everything stays on the device.
import { getVisualDimensions, loadVideo, seekVideoFrame } from "../lib/media.js";
import { sampleSourceTimes } from "../lib/poseSubjects.js";
import { findSpeechRanges } from "../lib/silenceRemoval.js";
import { analyzeVideoPauses } from "../lib/sileroVad.js";
import { createVideoFrameReader } from "../lib/videoFrameReader.js";

function ask(worker, image, signal) {
  return new Promise((resolve, reject) => {
    const finish = (error, data) => {
      worker.onmessage = null; worker.onerror = null;
      signal.removeEventListener("abort", abort);
      if (error) reject(error); else resolve(data);
    };
    const abort = () => finish(signal.reason);
    signal.addEventListener("abort", abort, { once: true });
    worker.onerror = () => finish(new Error("POSE_WORKER_FAILED"));
    worker.onmessage = ({ data }) => finish(data.error ? new Error(data.error) : null, data);
    worker.postMessage(image, [image]);
  });
}

async function analyzePicture(segment, signal, onProgress) {
  const worker = new Worker(new URL("./director.worker.js", import.meta.url), { type: "module" });
  const url = segment.blob instanceof Blob ? URL.createObjectURL(segment.blob) : "";
  let video, reader;
  try {
    video = await loadVideo(url || segment.src, { signal });
    const sourceSize = getVisualDimensions(video);
    const offset = Math.max(0, Number(segment.sourceStart) || 0);
    const end = Math.min(video.duration, offset + Number(segment.duration));
    // Eight looks a second catch a punch; very long takes are sampled thinner.
    const times = sampleSourceTimes(offset, end, 8, 2400).map((time) => Math.max(offset, Math.min(video.duration - 0.001, time)));
    reader = await createVideoFrameReader(segment, times, sourceSize, signal).catch(() => null);
    const scale = Math.min(1, 640 / Math.max(sourceSize.width, sourceSize.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(2, Math.round(sourceSize.width * scale));
    canvas.height = Math.max(2, Math.round(sourceSize.height * scale));
    const context = canvas.getContext("2d", { alpha: false });
    const samples = [];
    for (const time of times) {
      signal.throwIfAborted();
      let frame = null;
      if (reader) {
        try { frame = await reader.next(); } catch { signal.throwIfAborted(); await reader.dispose().catch(() => {}); reader = null; }
      }
      if (!frame) {
        await seekVideoFrame(video, time, 0.001, signal, { decodedOnly: true });
        context.drawImage(video, 0, 0, canvas.width, canvas.height);
        frame = canvas;
      }
      const { people, change } = await ask(worker, await createImageBitmap(frame), signal);
      samples.push({ time: time - offset, people, change });
      onProgress(samples.length / times.length);
    }
    return { samples, sourceSize, offset };
  } finally {
    worker.terminate();
    await reader?.dispose().catch(() => {});
    if (video) { video.pause(); video.removeAttribute("src"); video.load(); }
    if (url) URL.revokeObjectURL(url);
  }
}

async function analyzeSpeech(segment, language, signal, onProgress) {
  try {
    const probabilities = await analyzeVideoPauses(segment, { language, signal, onProgress });
    return { speech: findSpeechRanges(probabilities, Number(segment.duration)) };
  } catch (error) {
    signal.throwIfAborted();
    // Silent or unreadable sound: edit by picture alone.
    if (error?.code === "pauseNoAudio") return { speech: null };
    console.warn("Speech analysis skipped", error);
    return { speech: null, speechFailed: true };
  }
}

export async function analyzeForDirector(segment, { language, signal, onProgress }) {
  const picture = await analyzePicture(segment, signal, (value) => onProgress(value * 0.85));
  const sound = await analyzeSpeech(segment, language, signal, (value) => onProgress(0.85 + value * 0.15));
  return { ...picture, ...sound, clipId: segment.id, duration: Number(segment.duration), aspect: picture.sourceSize.width / picture.sourceSize.height };
}
