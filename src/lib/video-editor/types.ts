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
