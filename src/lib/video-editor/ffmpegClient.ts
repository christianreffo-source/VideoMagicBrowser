import { FFmpeg } from '@ffmpeg/ffmpeg'
import { toBlobURL } from '@ffmpeg/util'
import { assetUrl } from './assetPath'

/**
 * Single-threaded FFmpeg.wasm core, self-hosted under /public/ffmpeg and
 * loaded same-origin as blob URLs.
 *
 * The single-threaded core is used on purpose: it does NOT require
 * SharedArrayBuffer, so the page works without cross-origin isolation
 * (COOP/COEP) headers. That keeps the rest of the site (and the Storyblok
 * preview embed) unaffected. The trade-off is slower processing.
 *
 * The core files are copied from node_modules into public/ffmpeg by
 * scripts/copy-ffmpeg-core.mjs (wired into the predev/prebuild npm scripts),
 * so there is no runtime dependency on an external CDN.
 */
const BASE_URL = assetUrl('/ffmpeg')

let ffmpeg: FFmpeg | null = null
let loadPromise: Promise<FFmpeg> | null = null

export type LogHandler = (message: string) => void
export type ProgressHandler = (ratio: number) => void

const logHandlers = new Set<LogHandler>()
const progressHandlers = new Set<ProgressHandler>()

export function onLog(handler: LogHandler): () => void {
  logHandlers.add(handler)
  return () => logHandlers.delete(handler)
}

export function onProgress(handler: ProgressHandler): () => void {
  progressHandlers.add(handler)
  return () => progressHandlers.delete(handler)
}

export async function getFFmpeg(
  onLoadProgress?: (ratio: number) => void,
): Promise<FFmpeg> {
  if (ffmpeg) return ffmpeg
  if (loadPromise) return loadPromise

  loadPromise = (async () => {
    const instance = new FFmpeg()

    instance.on('log', ({ message }) => {
      logHandlers.forEach((h) => h(message))
    })
    instance.on('progress', ({ progress }) => {
      progressHandlers.forEach((h) => h(Math.max(0, Math.min(1, progress))))
    })

    const [coreURL, wasmURL] = await Promise.all([
      toBlobURL(`${BASE_URL}/ffmpeg-core.js`, 'text/javascript'),
      toBlobURL(`${BASE_URL}/ffmpeg-core.wasm`, 'application/wasm'),
    ])

    onLoadProgress?.(0.5)
    await instance.load({ coreURL, wasmURL })
    onLoadProgress?.(1)

    ffmpeg = instance
    return instance
  })()

  return loadPromise
}

export function isLoaded(): boolean {
  return ffmpeg !== null
}
