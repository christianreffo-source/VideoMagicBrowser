export interface Scene {
  /** Stable id for React keys and reordering. */
  id: string
  start: number
  end: number
  /** Whether this scene is included in the final export. */
  included: boolean
  /** Object URL of a generated thumbnail, if available. */
  thumbnail?: string
}

export type LogoPosition =
  | 'top-left'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-right'
  | 'center'

export interface LogoSettings {
  enabled: boolean
  /** File chosen by the user, kept in memory only. */
  file: File | null
  position: LogoPosition
  /** Logo width as a percentage of the video width (1-50). */
  scalePercent: number
  /** Opacity 0-1. */
  opacity: number
  /** Margin from the edges in pixels. */
  margin: number
}

export interface AudioSettings {
  /** Master volume multiplier for the original audio (0 = mute). */
  masterVolume: number
  fadeIn: boolean
  fadeOut: boolean
  fadeDuration: number
  /** EBU R128 loudness normalization of the original (voice) track. */
  normalize: boolean
  /** Duck the background music down while the voice track is loud. */
  duck: boolean
  music: {
    enabled: boolean
    file: File | null
    volume: number
    /** Loop the music to cover the whole video. */
    loop: boolean
  }
}

export type ExportPresetId = 'original' | 'ig-reel' | 'ig-post' | 'ig-square'

/** How a different aspect ratio is filled: crop to fill, or blurred bands. */
export type FitMode = 'crop' | 'blur'

export interface ExportPreset {
  id: ExportPresetId
  label: string
  /** Output size; null keeps the source size. */
  width: number | null
  height: number | null
}

export const EXPORT_PRESETS: ExportPreset[] = [
  { id: 'original', label: 'Originale (stessa risoluzione)', width: null, height: null },
  { id: 'ig-reel', label: 'Instagram Reel / Storia · 9:16 · 1080×1920', width: 1080, height: 1920 },
  { id: 'ig-post', label: 'Instagram Post verticale · 4:5 · 1080×1350', width: 1080, height: 1350 },
  { id: 'ig-square', label: 'Instagram Post quadrato · 1:1 · 1080×1080', width: 1080, height: 1080 },
]

export interface ExportFormat {
  preset: ExportPresetId
  fit: FitMode
}

export const DEFAULT_FORMAT: ExportFormat = { preset: 'original', fit: 'blur' }

export const DEFAULT_LOGO: LogoSettings = {
  enabled: false,
  file: null,
  position: 'bottom-right',
  scalePercent: 12,
  opacity: 1,
  margin: 24,
}

export const DEFAULT_AUDIO: AudioSettings = {
  masterVolume: 1,
  fadeIn: false,
  fadeOut: false,
  fadeDuration: 1,
  normalize: false,
  duck: false,
  music: {
    enabled: false,
    file: null,
    volume: 0.3,
    loop: true,
  },
}
