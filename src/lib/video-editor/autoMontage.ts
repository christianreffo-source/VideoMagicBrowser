import { getFFmpeg, onLog } from './ffmpegClient'
import { buildScenes } from './sceneDetect'
import type { Scene } from './types'

export interface SilenceInterval {
  start: number
  end: number
}

export interface AutoMontageOptions {
  /** Silence threshold in dB (more negative = stricter, keeps more). */
  noiseDb: number
  /** Minimum silence duration (s) to be considered a pause worth cutting. */
  minSilence: number
  /** Padding (s) kept around speech so cuts don't clip words. */
  padding: number
}

export const DEFAULT_AUTO: AutoMontageOptions = {
  noiseDb: -30,
  minSilence: 0.5,
  padding: 0.1,
}

/**
 * Detects silent intervals in the input audio using FFmpeg's `silencedetect`
 * filter, parsing `silence_start` / `silence_end` from the log stream.
 */
export async function detectSilences(
  inputName: string,
  opts: AutoMontageOptions,
): Promise<SilenceInterval[]> {
  const ffmpeg = await getFFmpeg()
  const intervals: SilenceInterval[] = []
  let pendingStart: number | null = null

  const startRe = /silence_start:\s*(-?[0-9.]+)/
  const endRe = /silence_end:\s*([0-9.]+)/
  const detach = onLog((msg) => {
    const s = msg.match(startRe)
    if (s?.[1] != null) {
      pendingStart = Math.max(0, parseFloat(s[1]))
      return
    }
    const e = msg.match(endRe)
    if (e?.[1] != null && pendingStart != null) {
      intervals.push({ start: pendingStart, end: parseFloat(e[1]) })
      pendingStart = null
    }
  })

  try {
    await ffmpeg.exec([
      '-i',
      inputName,
      '-af',
      `silencedetect=noise=${opts.noiseDb}dB:d=${opts.minSilence}`,
      '-f',
      'null',
      '-',
    ])
  } finally {
    detach()
  }
  return intervals
}

/**
 * Turns detected silences into the set of scenes to KEEP: the spoken
 * (non-silent) stretches, padded slightly and merged when close together.
 */
export async function autoMontage(
  inputName: string,
  duration: number,
  opts: AutoMontageOptions,
): Promise<Scene[]> {
  const silences = await detectSilences(inputName, opts)
  if (silences.length === 0) {
    // nothing silent detected -> keep the whole clip as one scene
    return buildScenes([], duration)
  }

  // Build kept segments as the complement of the (padded) silence intervals.
  const kept: SilenceInterval[] = []
  let cursor = 0
  for (const s of silences) {
    const gapStart = Math.max(cursor, 0)
    const gapEnd = Math.min(s.start + opts.padding, duration)
    if (gapEnd - gapStart > 0.25) kept.push({ start: gapStart, end: gapEnd })
    cursor = Math.max(cursor, s.end - opts.padding)
  }
  if (duration - cursor > 0.25) kept.push({ start: cursor, end: duration })

  // Merge adjacent kept segments separated by a tiny gap.
  const merged: SilenceInterval[] = []
  for (const seg of kept) {
    const last = merged[merged.length - 1]
    if (last && seg.start - last.end < 0.2) {
      last.end = seg.end
    } else {
      merged.push({ ...seg })
    }
  }

  return keptToScenes(merged)
}

let counter = 0
function keptToScenes(ranges: SilenceInterval[]): Scene[] {
  return ranges.map((r) => {
    counter += 1
    return {
      id: `auto-${counter}-${Date.now()}`,
      start: r.start,
      end: r.end,
      included: true,
    }
  })
}
