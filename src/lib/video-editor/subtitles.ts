import { getFFmpeg } from './ffmpegClient'
import type { Scene } from './types'

/** A subtitle cue. Times are in seconds. */
export interface Cue {
  id: string
  start: number
  end: number
  text: string
}

let cueCounter = 0
function cueId(): string {
  cueCounter += 1
  return `cue-${cueCounter}-${Date.now()}`
}

// ---------------------------------------------------------------- audio

/** Extracts the input's audio as 16 kHz mono float32 PCM (what Whisper wants). */
export async function extractAudio16k(inputName: string): Promise<Float32Array> {
  const ffmpeg = await getFFmpeg()
  const out = 'whisper-audio.f32'
  await ffmpeg.exec([
    '-i',
    inputName,
    '-vn',
    '-ac',
    '1',
    '-ar',
    '16000',
    '-f',
    'f32le',
    '-c:a',
    'pcm_f32le',
    out,
  ])
  const data = (await ffmpeg.readFile(out)) as Uint8Array
  await ffmpeg.deleteFile(out).catch(() => {})
  // copy into an aligned buffer before viewing it as float32
  const copy = new Uint8Array(data.byteLength)
  copy.set(data)
  return new Float32Array(copy.buffer)
}

// ---------------------------------------------------------------- whisper

export interface TranscribeCallbacks {
  onDevice?: (device: 'webgpu' | 'wasm') => void
  /** Model download / load progress, 0-1, with the file being fetched. */
  onLoadProgress?: (ratio: number, file?: string) => void
  onTranscribing?: () => void
}

let worker: Worker | null = null
function getWorker(): Worker {
  if (!worker) {
    worker = new Worker(new URL('./whisper.worker.ts', import.meta.url), {
      type: 'module',
    })
  }
  return worker
}

/** Transcribes audio with Whisper in a Web Worker and returns timed cues. */
export function transcribe(
  audio: Float32Array,
  duration: number,
  language: string,
  cb: TranscribeCallbacks = {},
): Promise<Cue[]> {
  const w = getWorker()
  return new Promise((resolve, reject) => {
    const onMessage = (event: MessageEvent) => {
      const m = event.data
      switch (m.type) {
        case 'device':
          cb.onDevice?.(m.device)
          break
        case 'progress':
          if (m.status === 'progress' && typeof m.progress === 'number') {
            cb.onLoadProgress?.(m.progress / 100, m.file)
          }
          break
        case 'status':
          if (m.status === 'transcribing') cb.onTranscribing?.()
          break
        case 'result':
          w.removeEventListener('message', onMessage)
          resolve(chunksToCues(m.chunks, duration))
          break
        case 'error':
          w.removeEventListener('message', onMessage)
          reject(new Error(m.message))
          break
      }
    }
    w.addEventListener('message', onMessage)
    w.postMessage({ type: 'transcribe', audio, language }, [audio.buffer])
  })
}

interface WhisperChunk {
  timestamp: [number | null, number | null]
  text: string
}

export function chunksToCues(chunks: WhisperChunk[], duration: number): Cue[] {
  const cues: Cue[] = []
  for (const c of chunks) {
    const text = c.text.trim()
    if (!text) continue
    const start = c.timestamp[0] ?? 0
    const end = c.timestamp[1] ?? Math.min(duration, start + 4)
    if (end <= start) continue
    cues.push({ id: cueId(), start, end, text })
  }
  return cues
}

// ---------------------------------------------------------------- timeline

/**
 * Cues are stored against the ORIGINAL video. This maps them onto the edited
 * timeline (the included scenes, in the user's order), clipping cues that
 * straddle a cut and dropping those that fall in removed parts.
 */
export function remapCuesToEdit(cues: Cue[], scenes: Scene[]): Cue[] {
  const out: Cue[] = []
  let offset = 0
  for (const s of scenes) {
    if (!s.included) continue
    for (const c of cues) {
      const a = Math.max(c.start, s.start)
      const b = Math.min(c.end, s.end)
      if (b - a < 0.15) continue
      const start = a - s.start + offset
      const end = b - s.start + offset
      // A cue spanning a cut between scenes that stay adjacent in the edit
      // is continuous: extend it instead of emitting a duplicate.
      const prev = out[out.length - 1]
      if (prev && prev.id.startsWith(`${c.id}@`) && start - prev.end < 0.05) {
        prev.end = end
        continue
      }
      out.push({ id: `${c.id}@${s.id}`, start, end, text: c.text })
    }
    offset += s.end - s.start
  }
  return out
}

// ---------------------------------------------------------------- SRT

function srtTime(t: number): string {
  const ms = Math.max(0, Math.round(t * 1000))
  const h = Math.floor(ms / 3_600_000)
  const m = Math.floor((ms % 3_600_000) / 60_000)
  const s = Math.floor((ms % 60_000) / 1000)
  const r = ms % 1000
  const p = (n: number, w = 2) => n.toString().padStart(w, '0')
  return `${p(h)}:${p(m)}:${p(s)},${p(r, 3)}`
}

export function toSrt(cues: Cue[]): string {
  return cues
    .map(
      (c, i) =>
        `${i + 1}\n${srtTime(c.start)} --> ${srtTime(c.end)}\n${c.text.trim()}\n`,
    )
    .join('\n')
}

function parseSrtTime(s: string): number {
  const m = s.trim().match(/(\d+):(\d+):(\d+)[,.](\d+)/)
  if (!m) return NaN
  return (
    Number(m[1]) * 3600 +
    Number(m[2]) * 60 +
    Number(m[3]) +
    Number(m[4]!.padEnd(3, '0').slice(0, 3)) / 1000
  )
}

/** Parses SRT (or WebVTT-style timings) into cues. */
export function parseSrt(text: string): Cue[] {
  const blocks = text.replace(/\r/g, '').split(/\n\s*\n/)
  const cues: Cue[] = []
  for (const block of blocks) {
    const lines = block.split('\n').filter((l) => l.trim() !== '')
    const timeIdx = lines.findIndex((l) => l.includes('-->'))
    if (timeIdx < 0) continue
    const [a, b] = lines[timeIdx]!.split('-->')
    const start = parseSrtTime(a ?? '')
    const end = parseSrtTime(b ?? '')
    const body = lines.slice(timeIdx + 1).join('\n').trim()
    if (Number.isNaN(start) || Number.isNaN(end) || end <= start || !body) {
      continue
    }
    cues.push({ id: cueId(), start, end, text: body })
  }
  return cues
}
