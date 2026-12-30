/// <reference lib="webworker" />
/**
 * Runs Whisper speech recognition off the main thread with transformers.js.
 * Uses WebGPU when the browser exposes it (your GPU), otherwise falls back to
 * WebAssembly on the CPU. The model is downloaded from the Hugging Face Hub
 * on first use and then cached by the browser.
 */
import {
  pipeline,
  env,
  type AutomaticSpeechRecognitionPipeline,
} from '@huggingface/transformers'
import { assetUrl } from './assetPath'

const MODEL_ID = 'onnx-community/whisper-base'

// ONNX Runtime binaries are self-hosted under /public/ort (see
// scripts/copy-ffmpeg-core.mjs), so only the model weights come from the Hub.
env.allowLocalModels = false
if (env.backends.onnx.wasm) {
  env.backends.onnx.wasm.wasmPaths = assetUrl('/ort/')
}

type InMessage = { type: 'transcribe'; audio: Float32Array; language: string }

let transcriberPromise: Promise<AutomaticSpeechRecognitionPipeline> | null =
  null
let device: 'webgpu' | 'wasm' = 'wasm'

async function hasWebGPU(): Promise<boolean> {
  try {
    const gpu = (navigator as unknown as { gpu?: { requestAdapter(): Promise<unknown> } }).gpu
    if (!gpu) return false
    return !!(await gpu.requestAdapter())
  } catch {
    return false
  }
}

async function getTranscriber(): Promise<AutomaticSpeechRecognitionPipeline> {
  if (transcriberPromise) return transcriberPromise
  transcriberPromise = (async () => {
    device = (await hasWebGPU()) ? 'webgpu' : 'wasm'
    self.postMessage({ type: 'device', device })
    const progress_callback = (p: {
      status: string
      file?: string
      progress?: number
    }) => {
      self.postMessage({ type: 'progress', ...p })
    }
    const options =
      device === 'webgpu'
        ? {
            device: 'webgpu' as const,
            dtype: {
              encoder_model: 'fp32' as const,
              decoder_model_merged: 'q4' as const,
            },
            progress_callback,
          }
        : { device: 'wasm' as const, dtype: 'q8' as const, progress_callback }
    // The pipeline() overloads produce a union too complex for TS; the task
    // string guarantees the concrete pipeline type.
    const p = (await pipeline(
      'automatic-speech-recognition',
      MODEL_ID,
      options,
    )) as unknown as AutomaticSpeechRecognitionPipeline
    return p
  })()
  transcriberPromise.catch(() => {
    transcriberPromise = null
  })
  return transcriberPromise
}

self.addEventListener('message', async (event: MessageEvent<InMessage>) => {
  const msg = event.data
  if (msg.type !== 'transcribe') return
  try {
    const transcriber = await getTranscriber()
    self.postMessage({ type: 'status', status: 'transcribing' })
    const output = await transcriber(msg.audio, {
      language: msg.language,
      task: 'transcribe',
      return_timestamps: true,
      chunk_length_s: 30,
      stride_length_s: 5,
    })
    const result = Array.isArray(output) ? output[0] : output
    self.postMessage({
      type: 'result',
      device,
      chunks: (result as { chunks?: unknown[] }).chunks ?? [],
      text: (result as { text?: string }).text ?? '',
    })
  } catch (e) {
    self.postMessage({
      type: 'error',
      message: e instanceof Error ? e.message : String(e),
    })
  }
})
