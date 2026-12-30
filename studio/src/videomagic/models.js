// VideoMagic — catalog and downloader for the optional AI models. Files land in
// the same browser storage, under the same keys, that each AI tool reads from,
// so a tool finds its model already there.
import { fetchFirstAvailableModel, hubModelFileUrls, mirroredModelFileUrls } from "../lib/modelSources.js";
import { audioProcessingModelUrls, AUDIO_PROCESSING_HF_REVISION, AUDIO_PROCESSING_MODELS } from "../config/audioProcessingModels.js";
import { AUTOMATIC_CAPTION_MODEL_ID, AUTOMATIC_CAPTION_MODEL_REVISION, MODNET_MODEL_ID, MODNET_MODEL_REVISION, REMASTER_DRUNET_MODEL, REMASTER_DRUNET_MODEL_URL, YOLOS_TINY_MODEL_ID, YOLOS_TINY_MODEL_REVISION } from "../config/models.js";
import { VOICE_MODEL_HUGGING_FACE_REVISION, VOICE_MODEL_MODELSCOPE_REVISION } from "../config/voiceModels.js";
import { EXTRA_PIPER_VOICES, extraPiperUrl, SUPERTONIC_REPOSITORY, SUPERTONIC_REVISION, SUPERTONIC_STYLES } from "./italianVoices.js";
import { SILERO_HF_REVISION, sileroModelUrls } from "../config/sileroVad.js";
import { getRifeModelUrls, RIFE_HUGGING_FACE_REVISION } from "../lib/rifeModelSources.js";

export const SHARED_CACHE = "timeline-studio-model-cache-v5";
export const MUSIC_CACHE = "timeline-studio-model-cache-v4";
export const REPAIR_CACHE = "timeline-studio-migan-generator-256-webgpu-v1";
const STALL_MS = 45_000;
const ONNX_REPO = "timeline-studio-onnx-models";
const VOICE_REPO = "timeline-studio-voice-models";

const file = (repository, revision, path, size, urls, cache = SHARED_CACHE) => ({
  id: `${repository}/${revision}/${path}`, size, cache,
  urls: urls ?? (() => hubModelFileUrls({ repository, revision, path })),
});
const hub = (repository, revision, entries) => entries.map(([path, size]) => file(repository, revision, path, size));
const mirrored = (repository, revision, entries, { modelScopeRevision = revision, cache } = {}) => entries.map(([path, size]) => file(
  `haixin/${repository}`, revision, path, size,
  () => mirroredModelFileUrls({ repository, huggingFaceRevision: revision, modelScopeRevision, path }), cache,
));
const parts = (path, letters, last) => [...letters].map((letter, index) => [
  `${path}.part-a${letter}`, index === letters.length - 1 ? last : 50_000_000,
]);
const audioClean = (name) => AUDIO_PROCESSING_MODELS[name].files.map(({ path, size }) => file(
  `haixin/${VOICE_REPO}`, AUDIO_PROCESSING_HF_REVISION, `audio-denoise-v1/${path}`, size, () => audioProcessingModelUrls(path),
));
const rife = () => file(`haixin/${ONNX_REPO}`, RIFE_HUGGING_FACE_REVISION, "rife-v4.17-lite/rife_v4.17_lite_v2.onnx", 10_541_215, () => getRifeModelUrls());

// Natural voices used for text to speech, stored by the voice runtime in OPFS.
const VOICES = {
  de: ["de_DE-thorsten-medium", 63_201_294, 4_819], es: ["es_ES-davefx-medium", 63_201_294, 4_817],
  fr: ["fr_FR-siwis-medium", 63_201_294, 4_875], it: ["it_IT-riccardo-x_low", 28_130_791, 4_161],
  pt: ["pt_BR-faber-medium", 63_201_294, 4_855],
};
function voiceFiles([id, size, configSize]) {
  const [locale, name, quality] = id.split("-");
  const folder = `${locale.split("_")[0]}/${locale}/${name}/${quality}`;
  return [[`${id}.onnx`, size], [`${id}.onnx.json`, configSize]].map(([fileName, bytes]) => ({
    id: `piper/${fileName}`, size: bytes, voiceFile: fileName,
    urls: () => [`https://huggingface.co/diffusionstudio/piper-voices/resolve/main/${folder}/${fileName}`],
  }));
}

const extraVoiceFiles = () => Object.entries(EXTRA_PIPER_VOICES).flatMap(([id, voice]) => [["", voice.size], [".json", voice.configSize]].map(([suffix, size]) => ({
  id: `piper/${id}.onnx${suffix}`, size, voiceFile: `${id}.onnx${suffix}`, urls: () => [extraPiperUrl(voice, suffix)],
})));

/** Models for this browser. `gpu` follows the choice each AI worker makes. */
export function modelCatalog({ gpu, language }) {
  const webgpu = Boolean(gpu);
  const depthRevision = "a0806c6fb9484894dcb78df523156d244461515d";
  const outlineRevision = "f1005093a90dec7a23746518f9623ee6aaba9cdc";
  const avatarRevision = "a201b681c8f96672b5c3f624e32d4dc932f150af";
  return [
    { id: "captions", recommended: true, files: [
      ...hub(AUTOMATIC_CAPTION_MODEL_ID, AUTOMATIC_CAPTION_MODEL_REVISION, [
        ["config.json", 2_227], ["generation_config.json", 3_893], ["preprocessor_config.json", 339], ["tokenizer.json", 2_480_466], ["tokenizer_config.json", 282_683],
        ["onnx/encoder_model_quantized.onnx", 92_240_498], ["onnx/decoder_model_merged_quantized.onnx", 156_795_750],
      ]),
      file(`haixin/${VOICE_REPO}`, SILERO_HF_REVISION, "silero-vad/model.onnx", 2_243_022, () => sileroModelUrls()),
    ] },
    { id: "person", recommended: true, files: [
      ...hub(YOLOS_TINY_MODEL_ID, YOLOS_TINY_MODEL_REVISION, [["config.json", 4_145], ["preprocessor_config.json", 457],
        webgpu ? ["onnx/model_fp16.onnx", 13_341_636] : ["onnx/model_quantized.onnx", 9_661_148]]),
      ...hub(MODNET_MODEL_ID, MODNET_MODEL_REVISION, [["config.json", 83], ["preprocessor_config.json", 365],
        webgpu ? ["onnx/model.onnx", 25_888_640] : ["onnx/model_quantized.onnx", 6_632_188]]),
    ] },
    { id: "outline", recommended: true, files: [
      ...mirrored(ONNX_REPO, outlineRevision, [["object-outline/nanodet-plus-m_320.onnx", 4_793_615], ["object-outline/magic_touch_512.tflite", 18_000_426]]),
      ...hub("Xenova/slimsam-77-uniform", "5850ab45f587c112167512ffef949107115e26a0", [["config.json", 379], ["preprocessor_config.json", 466],
        ...(webgpu ? [["onnx/vision_encoder_fp16.onnx", 12_170_657], ["onnx/prompt_encoder_mask_decoder_fp16.onnx", 8_550_118]]
          : [["onnx/vision_encoder_quantized.onnx", 8_882_165], ["onnx/prompt_encoder_mask_decoder_quantized.onnx", 4_903_810]])]),
    ] },
    { id: "clean", recommended: true, files: [...audioClean("rnnoise"), ...audioClean("deepfilter")] },
    ...(VOICES[language] ? [{ id: "voice", recommended: true, files: voiceFiles(VOICES[language]) }] : []),
    ...(language === "it" ? [
      { id: "voicesit", files: extraVoiceFiles() },
      { id: "supertonic", files: [
        ...mirrored(VOICE_REPO, VOICE_MODEL_HUGGING_FACE_REVISION, [
          ["supertonic/onnx/tts.json", 8_253], ["supertonic/onnx/unicode_indexer.json", 277_676], ["supertonic/onnx/duration_predictor.onnx", 3_700_147],
          ["supertonic/onnx/text_encoder.onnx", 36_416_150], ["supertonic/onnx/vector_estimator.onnx", 256_534_781], ["supertonic/onnx/vocoder.onnx", 101_424_195],
          ["supertonic/voice_styles/F1.json", 292_046],
        ], { modelScopeRevision: VOICE_MODEL_MODELSCOPE_REVISION }),
        ...hub(SUPERTONIC_REPOSITORY, SUPERTONIC_REVISION, SUPERTONIC_STYLES.map(({ path, size }) => [path, size])),
      ] },
    ] : []),
    { id: "repair", recommended: true, needsGpu: true, files: mirrored(ONNX_REPO, "d551be137b16ecdf12637387f2fb4776565e763f",
      [["migan-webgpu/migan-generator-256.onnx", 24_743_604]], { cache: REPAIR_CACHE }) },
    { id: "depth", needsGpu: true, files: [
      ...mirrored(ONNX_REPO, depthRevision, [["depth-anything-v2-small/config.json", 38], ["depth-anything-v2-small/preprocessor_config.json", 461],
        ["depth-anything-v2-small/onnx/model_q4f16.onnx", 19_126_267]], { modelScopeRevision: "4cc757f80330e22cb8f82b628c53ceca6307fd12" }),
      rife(),
    ] },
    { id: "remaster", files: [file(REMASTER_DRUNET_MODEL.id, REMASTER_DRUNET_MODEL.revision, REMASTER_DRUNET_MODEL.file, 2_141_385, () => [REMASTER_DRUNET_MODEL_URL])] },
    { id: "vocals", files: mirrored("timeline-studio-vocal-remover", "927cd9272154b85c53518daf44063ee033ee22c3", [
      ["model.json", 761_322], ...Array.from({ length: 16 }, (_, index) => [`group1-shard${index + 1}of16.bin`, index === 15 ? 3_792_112 : 4_194_304]),
    ]) },
    { id: "music", needsGpu: true, files: mirrored("stable-audio-3-small-music-onnx", "0b8a05e0bc3511e674b4cb3413d3ef6c48880cdb", [
      ["onnx/text_encoder_q4_chunks.json", 330], ["onnx/number_conditioner_chunks.json", 84], ["onnx/dit_q4_chunks.json", 367], ["onnx/decoder_q4_chunks.json", 155],
      ["tokenizer/tokenizer.json", 34_362_428], ["tokenizer/tokenizer_config.json", 469], ["onnx/number_conditioner.onnx", 798_844],
      ["onnx/text_encoder_q4.onnx", 2_232_988], ["onnx/text_encoder_q4_chunk_0.data", 98_304_000], ["onnx/text_encoder_q4_chunk_1.data", 99_418_112], ["onnx/text_encoder_q4_chunk_2.data", 14_811_136],
      ["onnx/dit_q4.onnx", 5_929_366], ["onnx/dit_q4_chunk_0.data", 96_468_992], ["onnx/dit_q4_chunk_1.data", 99_614_720], ["onnx/dit_q4_chunk_2.data", 99_614_720], ["onnx/dit_q4_chunk_3.data", 84_451_328],
      ["onnx/decoder_q4.onnx", 1_653_261], ["onnx/decoder_q4_chunk_0.data", 44_894_208],
    ], { cache: MUSIC_CACHE }) },
    { id: "avatar", needsGpu: true, files: [
      ...mirrored(ONNX_REPO, avatarRevision, [
        ...parts("joyvasa/joyvasa-audio.onnx", "abcdefgh", 28_452_736), ["joyvasa/joyvasa-denoiser.onnx", 33_558_033],
        ["joyvasa/joyvasa-conditioning.bin", 14_184], ["joyvasa/joyvasa-schedule.bin", 408], ["joyvasa/joyvasa-motion-template.json", 9_014],
        ["liveportrait-webgpu/liveportrait-appearance_feature_extractor.onnx", 3_355_896], ["liveportrait-webgpu/liveportrait-stitching.onnx", 182_363],
        ...parts("liveportrait-webgpu/liveportrait-motion-extractor.onnx", "abc", 12_593_241),
        ...parts("liveportrait-webgpu/liveportrait-generator-quality-fp16.onnx", "abcde", 10_713_678),
      ]),
      rife(),
    ] },
    { id: "faceswap", needsGpu: true, files: mirrored(ONNX_REPO, "53cc92dcba612522b1a472189f023870fb36dbcd", [
      ["mobilefaceswap-224/mobilefaceswap_identity.onnx", 209_144_485], ["mobilefaceswap-224/mobilefaceswap_conditioner.onnx", 82_888_707],
      ["mobilefaceswap-224/mobilefaceswap_generator.onnx", 368_108], ["mobilefaceswap-224/scrfd_10g_bnkps.onnx", 16_923_827],
    ], { modelScopeRevision: "c7e23ba0313f5a96bd1bf2115d98dee1961be5cd" }) },
  ];
}

export const modelSize = (model) => model.files.reduce((sum, { size }) => sum + size, 0);

/** The service worker leaves flagged requests alone; this module stores them. */
export function directUrl(url) {
  const next = new URL(url);
  next.searchParams.set("vm-direct", "1");
  return next.href;
}

const cacheKey = (entry) => `${globalThis.location.origin}/__model-cache__/${entry.id}`;

async function voiceFolder(create) {
  return (await navigator.storage.getDirectory()).getDirectoryHandle("piper", { create });
}

export async function isStored(entry) {
  try {
    if (entry.voiceFile) return (await (await (await voiceFolder(false)).getFileHandle(entry.voiceFile)).getFile()).size === entry.size;
    if (!await caches.has(entry.cache)) return false;
    return Boolean(await (await caches.open(entry.cache)).match(cacheKey(entry)));
  } catch {
    return false;
  }
}

async function removeEntry(entry) {
  if (entry.voiceFile) await (await voiceFolder(false)).removeEntry(entry.voiceFile).catch(() => {});
  else await (await caches.open(entry.cache)).delete(cacheKey(entry));
}

async function store(entry, stream) {
  if (entry.voiceFile) {
    // Buffered first, so a broken download never replaces a complete voice.
    const chunks = [];
    const reader = stream.getReader();
    for (;;) { const { done, value } = await reader.read(); if (done) break; chunks.push(value); }
    const writable = await (await (await voiceFolder(true)).getFileHandle(entry.voiceFile, { create: true })).createWritable();
    await writable.write(new Blob(chunks));
    await writable.close();
    return;
  }
  // Cache Storage commits an entry only when its stream ends without errors.
  await (await caches.open(entry.cache)).put(cacheKey(entry), new Response(stream, {
    headers: { "Content-Type": entry.id.endsWith(".json") ? "application/json" : entry.id.endsWith(".js") ? "text/javascript" : entry.id.endsWith(".wasm") ? "application/wasm" : "application/octet-stream", "Content-Length": String(entry.size) },
  }));
}

/** Downloads one file, checking its length. `onBytes` gets the bytes so far. */
export async function downloadFile(entry, { signal, onBytes, fetchModel = fetchFirstAvailableModel, save = store } = {}) {
  let failure;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    signal?.throwIfAborted();
    const controller = new AbortController();
    const cancel = () => controller.abort(signal.reason);
    signal?.addEventListener("abort", cancel, { once: true });
    let timer;
    const alive = () => { clearTimeout(timer); timer = setTimeout(() => controller.abort(new Error("STALLED")), STALL_MS); };
    try {
      alive();
      const urls = entry.urls();
      if (attempt % 2) urls.reverse(); // Try the other mirror after a failure.
      const { response } = await fetchModel(urls.map(directUrl), { signal: controller.signal });
      let loaded = 0;
      const counted = response.body.pipeThrough(new TransformStream({
        transform(chunk, sink) { alive(); loaded += chunk.byteLength; onBytes?.(Math.min(loaded, entry.size)); sink.enqueue(chunk); },
        flush() { if (loaded !== entry.size) throw new Error(`INCOMPLETE:${loaded}:${entry.size}`); },
      }));
      await save(entry, counted);
      return;
    } catch (error) {
      signal?.throwIfAborted();
      if (error?.name === "QuotaExceededError") throw error;
      failure = error;
      onBytes?.(0);
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", cancel);
    }
  }
  throw failure;
}

// Download state lives outside React, so closing the window does not stop it.
let state = { models: {}, persisted: null, usage: null };
const listeners = new Set();
const controllers = new Map();
let queue = Promise.resolve();
const update = (patch) => { state = { ...state, ...patch }; listeners.forEach((listener) => listener()); };
const updateModel = (id, patch) => update({ models: { ...state.models, [id]: { ...state.models[id], ...patch } } });
export const getModelState = () => state;
export const subscribeModels = (listener) => { listeners.add(listener); return () => listeners.delete(listener); };

export async function refreshModels(catalog) {
  await Promise.all(catalog.map(async (model) => {
    const stored = await Promise.all(model.files.map(isStored));
    if (controllers.has(model.id)) return;
    const bytes = model.files.reduce((sum, { size }, index) => sum + (stored[index] ? size : 0), 0);
    updateModel(model.id, { status: stored.every(Boolean) ? "ready" : state.models[model.id]?.status === "failed" ? "failed" : "missing", bytes });
  }));
  const [estimate, persisted] = await Promise.all([navigator.storage?.estimate?.().catch(() => null), navigator.storage?.persisted?.().catch(() => null)]);
  update({ usage: estimate?.usage ?? null, persisted: persisted ?? null });
}

async function runDownload(model, controller) {
  const { signal } = controller;
  try {
    signal.throwIfAborted();
    updateModel(model.id, { status: "downloading" });
    const progress = new Map();
    const report = () => updateModel(model.id, { bytes: [...progress.values()].reduce((sum, value) => sum + value, 0) });
    const waiting = [];
    await Promise.all(model.files.map(async (entry) => {
      if (await isStored(entry)) progress.set(entry, entry.size);
      else waiting.push(entry);
    }));
    const needed = waiting.reduce((sum, { size }) => sum + size, 0);
    const { quota, usage } = await navigator.storage?.estimate?.().catch(() => ({})) ?? {};
    if (quota && quota - usage < needed) throw new DOMException("Not enough space", "QuotaExceededError");
    waiting.sort((left, right) => right.size - left.size);
    let last = 0;
    await Promise.all(Array.from({ length: 3 }, async () => {
      for (let entry = waiting.shift(); entry; entry = waiting.shift()) {
        const current = entry;
        await downloadFile(current, { signal, onBytes: (bytes) => {
          progress.set(current, bytes);
          if (performance.now() - last > 150) { last = performance.now(); report(); }
        } });
        progress.set(current, current.size);
        report();
      }
    }));
    updateModel(model.id, { status: "ready" });
  } catch (error) {
    const cancelled = signal.aborted && signal.reason?.name === "AbortError";
    if (!cancelled) console.warn(`Model download failed: ${model.id}`, error);
    updateModel(model.id, { status: cancelled ? "missing" : "failed", error: error?.name === "QuotaExceededError" ? "space" : "network" });
    controller.abort(); // Stop the sibling files too.
  } finally {
    controllers.delete(model.id);
  }
}

/** Queues models one after the other; finished files are never fetched twice. */
export function downloadModels(models, catalog) {
  if (navigator.storage?.persist) navigator.storage.persist().then((persisted) => update({ persisted })).catch(() => {});
  for (const model of models) {
    if (controllers.has(model.id) || state.models[model.id]?.status === "ready") continue;
    const controller = new AbortController();
    controllers.set(model.id, controller);
    updateModel(model.id, { status: "queued", error: null });
    queue = queue.then(() => runDownload(model, controller)).then(() => refreshModels(catalog)).catch(() => {});
  }
}

export function cancelDownload(id) {
  controllers.get(id)?.abort();
  if (state.models[id]?.status === "queued") updateModel(id, { status: "missing" });
}

/** Removes a model but keeps files another downloaded model still needs. */
export function removableFiles(model, catalog, models) {
  const shared = new Set(catalog.filter(({ id }) => id !== model.id && ["ready", "queued", "downloading"].includes(models[id]?.status)).flatMap(({ files }) => files.map(({ id }) => id)));
  return model.files.filter(({ id }) => !shared.has(id));
}

export async function removeModel(model, catalog) {
  await Promise.all(removableFiles(model, catalog, state.models).map(removeEntry));
  await refreshModels(catalog);
}

/** "ready", "blocked" (API present, no usable GPU) or "missing". */
export async function webGpuStatus() {
  if (!navigator.gpu) return "missing";
  return await navigator.gpu.requestAdapter({ powerPreference: "high-performance" }).catch(() => null) ? "ready" : "blocked";
}
