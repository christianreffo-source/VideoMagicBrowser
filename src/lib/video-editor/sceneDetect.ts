import { fetchFile } from '@ffmpeg/util'
import { getFFmpeg, onLog } from './ffmpegClient'
import type { Scene } from './types'

let sceneCounter = 0
function nextId(): string {
  sceneCounter += 1
  return `scene-${sceneCounter}-${Date.now()}`
}

/**
 * Detects scene-change timestamps using FFmpeg's `select='gt(scene,T)'`
 * filter combined with `showinfo`, which prints `pts_time:` for every frame
 * that passes the threshold. We parse those timestamps from the log stream.
 *
 * @param threshold 0-1, higher = fewer/larger scenes. ~0.3-0.4 works well.
 */
export async function detectScenes(
  inputName: string,
  duration: number,
  threshold = 0.35,
): Promise<Scene[]> {
  const ffmpeg = await getFFmpeg()

  const cutTimes: number[] = []
  const ptsRegex = /pts_time:([0-9.]+)/
  const detach = onLog((message) => {
    const match = message.match(ptsRegex)
    if (match?.[1]) {
      const t = parseFloat(match[1])
      if (!Number.isNaN(t)) cutTimes.push(t)
    }
  })

  try {
    await ffmpeg.exec([
      '-i',
      inputName,
      '-filter:v',
      `select='gt(scene,${threshold})',showinfo`,
      '-f',
      'null',
      '-',
    ])
  } finally {
    detach()
  }

  return buildScenes(cutTimes, duration)
}

/** Turns a sorted list of cut points into contiguous scene segments. */
export function buildScenes(cutTimes: number[], duration: number): Scene[] {
  const points = Array.from(new Set(cutTimes))
    .filter((t) => t > 0.05 && t < duration - 0.05)
    .sort((a, b) => a - b)

  const boundaries = [0, ...points, duration]
  const scenes: Scene[] = []
  for (let i = 0; i < boundaries.length - 1; i++) {
    const start = boundaries[i]!
    const end = boundaries[i + 1]!
    if (end - start < 0.2) continue // skip tiny slivers
    scenes.push({ id: nextId(), start, end, included: true })
  }

  // If nothing was detected, treat the whole clip as one scene.
  if (scenes.length === 0) {
    scenes.push({ id: nextId(), start: 0, end: duration, included: true })
  }
  return scenes
}

/**
 * Extracts a single-frame JPEG thumbnail at the given time and returns an
 * object URL. Caller is responsible for revoking the URL.
 */
export async function generateThumbnail(
  inputName: string,
  time: number,
  width = 240,
): Promise<string> {
  const ffmpeg = await getFFmpeg()
  const out = `thumb-${Math.round(time * 1000)}.jpg`
  await ffmpeg.exec([
    '-ss',
    time.toFixed(3),
    '-i',
    inputName,
    '-frames:v',
    '1',
    '-vf',
    `scale=${width}:-1`,
    '-q:v',
    '4',
    out,
  ])
  const data = await ffmpeg.readFile(out)
  await ffmpeg.deleteFile(out).catch(() => {})
  const blob = new Blob([data as unknown as BlobPart], { type: 'image/jpeg' })
  return URL.createObjectURL(blob)
}

export async function writeInput(name: string, file: File): Promise<void> {
  const ffmpeg = await getFFmpeg()
  await ffmpeg.writeFile(name, await fetchFile(file))
}
