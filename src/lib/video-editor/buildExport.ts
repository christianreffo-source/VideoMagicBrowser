import { fetchFile } from '@ffmpeg/util'
import { getFFmpeg } from './ffmpegClient'
import { assetUrl } from './assetPath'
import {
  EXPORT_PRESETS,
  type AudioSettings,
  type ExportFormat,
  type LogoSettings,
  type Scene,
} from './types'

export interface ExportOptions {
  inputName: string
  scenes: Scene[]
  /** Scenes order as the user arranged them (ids). */
  order: string[]
  videoWidth: number
  logo: LogoSettings
  audio: AudioSettings
  /**
   * SRT text already mapped onto the edited timeline. When set, it is burned
   * into the picture with libass.
   */
  burnSubtitlesSrt?: string | null
  /** Output size/encoding preset (e.g. Instagram). Defaults to original. */
  format?: ExportFormat
}

export const SUBS_FILE = 'subs.srt'
const FONT_DIR = '/fonts'
const FONT_FILES = ['DejaVuSans.ttf', 'DejaVuSans-Bold.ttf']

interface BuiltCommand {
  args: string[]
  outputName: string
  /** Extra files that must be written to FFmpeg FS before exec. */
  inputs: { name: string; file: File }[]
}

function overlayXY(position: LogoSettings['position'], margin: number): string {
  switch (position) {
    case 'top-left':
      return `${margin}:${margin}`
    case 'top-right':
      return `main_w-overlay_w-${margin}:${margin}`
    case 'bottom-left':
      return `${margin}:main_h-overlay_h-${margin}`
    case 'center':
      return `(main_w-overlay_w)/2:(main_h-overlay_h)/2`
    case 'bottom-right':
    default:
      return `main_w-overlay_w-${margin}:main_h-overlay_h-${margin}`
  }
}

/**
 * Builds the FFmpeg command that produces the final edit: it trims and
 * concatenates the selected scenes in the chosen order, overlays the logo,
 * and processes the audio (volume, fades, optional background music).
 */
export function buildExportCommand(opts: ExportOptions): BuiltCommand {
  const { inputName, scenes, order, videoWidth, logo, audio } = opts
  const byId = new Map(scenes.map((s) => [s.id, s]))
  const selected = order
    .map((id) => byId.get(id))
    .filter((s): s is Scene => !!s && s.included)

  if (selected.length === 0) {
    throw new Error('Nessuna scena selezionata per l’export.')
  }

  const totalDuration = selected.reduce((sum, s) => sum + (s.end - s.start), 0)

  // ---- assemble inputs ----
  const inputs: { name: string; file: File }[] = []
  const args: string[] = ['-i', inputName]

  let logoIndex = -1
  if (logo.enabled && logo.file) {
    logoIndex = inputs.length + 1
    const logoName = `logo.${extFromFile(logo.file, 'png')}`
    inputs.push({ name: logoName, file: logo.file })
    args.push('-i', logoName)
  }

  let musicIndex = -1
  if (audio.music.enabled && audio.music.file) {
    if (audio.music.loop) args.push('-stream_loop', '-1')
    musicIndex = inputs.length + 1
    const musicName = `music.${extFromFile(audio.music.file, 'mp3')}`
    inputs.push({ name: musicName, file: audio.music.file })
    args.push('-i', musicName)
  }

  // ---- filter_complex ----
  const filters: string[] = []

  // 1. trim + concat selected scenes
  selected.forEach((s, i) => {
    filters.push(
      `[0:v]trim=start=${s.start.toFixed(3)}:end=${s.end.toFixed(3)},setpts=PTS-STARTPTS[v${i}]`,
    )
    filters.push(
      `[0:a]atrim=start=${s.start.toFixed(3)}:end=${s.end.toFixed(3)},asetpts=PTS-STARTPTS[a${i}]`,
    )
  })
  const concatInputs = selected.map((_, i) => `[v${i}][a${i}]`).join('')
  filters.push(
    `${concatInputs}concat=n=${selected.length}:v=1:a=1[vbase][abase]`,
  )

  // 2. video: optional reframe to a social format (before logo/subtitles so
  //    those are placed in the final frame)
  const preset =
    EXPORT_PRESETS.find((p) => p.id === (opts.format?.preset ?? 'original')) ??
    EXPORT_PRESETS[0]!
  const social = preset.width != null && preset.height != null
  let videoOut = '[vbase]'
  if (social) {
    const W = preset.width!
    const H = preset.height!
    if (opts.format?.fit === 'crop') {
      filters.push(
        `[vbase]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},setsar=1,fps=30[vfmt]`,
      )
    } else {
      // Fit the whole picture, filling the empty bands with a blurred copy.
      filters.push(`[vbase]split=2[vbg][vfg]`)
      filters.push(
        `[vbg]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},boxblur=20:2[vbgb]`,
      )
      filters.push(
        `[vfg]scale=${W}:${H}:force_original_aspect_ratio=decrease[vfgs]`,
      )
      filters.push(
        `[vbgb][vfgs]overlay=(W-w)/2:(H-h)/2,setsar=1,fps=30[vfmt]`,
      )
    }
    videoOut = '[vfmt]'
  }
  const frameWidth = social ? preset.width! : videoWidth

  // 3. video: optional logo overlay
  if (logoIndex >= 0) {
    const logoW = Math.max(8, Math.round((frameWidth * logo.scalePercent) / 100))
    filters.push(
      `[${logoIndex}:v]scale=${logoW}:-1,format=rgba,colorchannelmixer=aa=${logo.opacity}[logo]`,
    )
    filters.push(
      `${videoOut}[logo]overlay=${overlayXY(logo.position, logo.margin)}:format=auto[vout]`,
    )
    videoOut = '[vout]'
  }

  // 3b. video: optional burned-in subtitles (libass, self-hosted font).
  //     libass scales SRT text with frame height, so tall formats need a
  //     smaller nominal size to keep lines within the width.
  if (opts.burnSubtitlesSrt) {
    const fontSize =
      preset.id === 'ig-reel' ? 10 : preset.id === 'ig-post' ? 13 : preset.id === 'ig-square' ? 14 : 18
    const style = `FontName=DejaVu Sans,FontSize=${fontSize},Bold=1,Outline=2,Shadow=0,BorderStyle=1,MarginV=${social ? 40 : 22}`
    filters.push(
      `${videoOut}subtitles=filename=${SUBS_FILE}:fontsdir=${FONT_DIR}:force_style='${style}'[vsub]`,
    )
    videoOut = '[vsub]'
  }

  // 3. audio: volume + optional loudness normalization + fades on the voice
  const aChain: string[] = [`volume=${audio.masterVolume}`]
  if (audio.normalize) {
    // EBU R128 single-pass normalization to broadcast target levels.
    aChain.push('loudnorm=I=-16:TP=-1.5:LRA=11')
  }
  if (audio.fadeIn) {
    aChain.push(`afade=t=in:st=0:d=${audio.fadeDuration}`)
  }
  if (audio.fadeOut) {
    const st = Math.max(0, totalDuration - audio.fadeDuration)
    aChain.push(`afade=t=out:st=${st.toFixed(3)}:d=${audio.fadeDuration}`)
  }
  filters.push(`[abase]${aChain.join(',')}[amain]`)

  // 4. optional background music, trimmed to the output length and mixed.
  //    When ducking is on, the music is compressed using the voice as the
  //    sidechain key so it drops automatically whenever someone speaks.
  let audioOut = '[amain]'
  if (musicIndex >= 0) {
    filters.push(
      `[${musicIndex}:a]volume=${audio.music.volume},atrim=duration=${totalDuration.toFixed(3)},asetpts=PTS-STARTPTS[amusic]`,
    )
    if (audio.duck) {
      filters.push(`[amain]asplit=2[amain_mix][amain_key]`)
      filters.push(
        `[amusic][amain_key]sidechaincompress=threshold=0.03:ratio=8:attack=20:release=300[amusic_ducked]`,
      )
      filters.push(
        `[amain_mix][amusic_ducked]amix=inputs=2:duration=first:normalize=0[aout]`,
      )
    } else {
      filters.push(
        `[amain][amusic]amix=inputs=2:duration=first:normalize=0[aout]`,
      )
    }
    audioOut = '[aout]'
  }

  args.push('-filter_complex', filters.join(';'))
  args.push('-map', videoOut, '-map', audioOut)

  // ---- encoding ----
  const outputName = 'output.mp4'
  if (social) {
    // Instagram-friendly: H.264 High, 30 fps, capped bitrate, AAC 44.1 kHz.
    args.push(
      '-c:v', 'libx264',
      '-preset', 'veryfast',
      '-profile:v', 'high',
      '-crf', '23',
      '-maxrate', '5M',
      '-bufsize', '10M',
      '-pix_fmt', 'yuv420p',
      '-r', '30',
      '-c:a', 'aac',
      '-b:a', '128k',
      '-ar', '44100',
      '-movflags', '+faststart',
      outputName,
    )
  } else {
    args.push(
      '-c:v', 'libx264',
      '-preset', 'ultrafast',
      '-pix_fmt', 'yuv420p',
      '-c:a', 'aac',
      '-b:a', '192k',
      '-movflags', '+faststart',
      outputName,
    )
  }

  return { args, outputName, inputs }
}

function extFromFile(file: File, fallback: string): string {
  const m = file.name.match(/\.([a-z0-9]+)$/i)
  return m?.[1] ? m[1].toLowerCase() : fallback
}

/** Writes inputs, runs the export, and returns the resulting MP4 as a Blob. */
export async function runExport(opts: ExportOptions): Promise<Blob> {
  const ffmpeg = await getFFmpeg()
  const { args, outputName, inputs } = buildExportCommand(opts)

  for (const input of inputs) {
    await ffmpeg.writeFile(input.name, await fetchFile(input.file))
  }

  if (opts.burnSubtitlesSrt) {
    await ffmpeg.writeFile(SUBS_FILE, opts.burnSubtitlesSrt)
    await ffmpeg.createDir(FONT_DIR).catch(() => {}) // may already exist
    for (const f of FONT_FILES) {
      await ffmpeg.writeFile(
        `${FONT_DIR}/${f}`,
        await fetchFile(assetUrl(`/fonts/${f}`)),
      )
    }
  }

  const code = await ffmpeg.exec(args)
  if (code !== 0) {
    throw new Error(
      `FFmpeg è terminato con codice ${code}. Controlla i file di input (il video deve avere una traccia audio).`,
    )
  }
  const data = await ffmpeg.readFile(outputName)
  await ffmpeg.deleteFile(outputName).catch(() => {})
  for (const input of inputs) {
    await ffmpeg.deleteFile(input.name).catch(() => {})
  }
  if (opts.burnSubtitlesSrt) await ffmpeg.deleteFile(SUBS_FILE).catch(() => {})
  return new Blob([data as unknown as BlobPart], { type: 'video/mp4' })
}
