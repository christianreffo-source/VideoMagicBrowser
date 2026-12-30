'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { getFFmpeg, onLog, onProgress } from '@/lib/video-editor/ffmpegClient'
import {
  detectScenes,
  generateThumbnail,
  writeInput,
} from '@/lib/video-editor/sceneDetect'
import { autoMontage, DEFAULT_AUTO } from '@/lib/video-editor/autoMontage'
import { runExport } from '@/lib/video-editor/buildExport'
import {
  extractAudio16k,
  parseSrt,
  remapCuesToEdit,
  toSrt,
  transcribe,
  type Cue,
} from '@/lib/video-editor/subtitles'
import {
  DEFAULT_AUDIO,
  DEFAULT_FORMAT,
  DEFAULT_LOGO,
  EXPORT_PRESETS,
  type ExportFormat,
  type ExportPresetId,
  type FitMode,
  type AudioSettings,
  type LogoSettings,
  type LogoPosition,
  type Scene,
} from '@/lib/video-editor/types'

const INPUT_NAME = 'input-source'

type Status =
  | 'idle'
  | 'loading-ffmpeg'
  | 'ready'
  | 'detecting'
  | 'transcribing'
  | 'exporting'
  | 'done'

function fmt(t: number): string {
  const m = Math.floor(t / 60)
  const s = Math.floor(t % 60)
  const ms = Math.floor((t % 1) * 10)
  return `${m}:${s.toString().padStart(2, '0')}.${ms}`
}

export default function VideoEditor() {
  const [status, setStatus] = useState<Status>('idle')
  const [logLine, setLogLine] = useState('')
  const [progress, setProgress] = useState(0)
  const [error, setError] = useState<string | null>(null)

  const [videoFile, setVideoFile] = useState<File | null>(null)
  const [videoUrl, setVideoUrl] = useState<string | null>(null)
  const [duration, setDuration] = useState(0)
  const [videoWidth, setVideoWidth] = useState(1280)

  const [threshold, setThreshold] = useState(0.35)
  const [scenes, setScenes] = useState<Scene[]>([])

  const [logo, setLogo] = useState<LogoSettings>(DEFAULT_LOGO)
  const [audio, setAudio] = useState<AudioSettings>(DEFAULT_AUDIO)

  /** Subtitle cues, timed against the ORIGINAL video. */
  const [cues, setCues] = useState<Cue[]>([])
  const [burnSubs, setBurnSubs] = useState(true)
  const [format, setFormat] = useState<ExportFormat>(DEFAULT_FORMAT)
  const [subDevice, setSubDevice] = useState<'webgpu' | 'wasm' | null>(null)
  const [subMsg, setSubMsg] = useState('')

  const [resultUrl, setResultUrl] = useState<string | null>(null)
  const videoElRef = useRef<HTMLVideoElement>(null)

  // wire up ffmpeg log/progress streams
  useEffect(() => {
    const offLog = onLog((m) => setLogLine(m))
    const offProgress = onProgress((r) => setProgress(r))
    return () => {
      offLog()
      offProgress()
    }
  }, [])

  // revoke object URLs on unmount / change
  useEffect(() => {
    return () => {
      if (videoUrl) URL.revokeObjectURL(videoUrl)
    }
  }, [videoUrl])

  const handleFile = useCallback(
    async (file: File) => {
      setError(null)
      setResultUrl(null)
      setScenes([])
      setCues([])
      setSubMsg('')
      if (videoUrl) URL.revokeObjectURL(videoUrl)

      const url = URL.createObjectURL(file)
      setVideoFile(file)
      setVideoUrl(url)

      try {
        setStatus('loading-ffmpeg')
        await getFFmpeg()
        await writeInput(INPUT_NAME, file)
        setStatus('ready')
      } catch (e) {
        setError(errMsg(e))
        setStatus('idle')
      }
    },
    [videoUrl],
  )

  const onLoadedMetadata = () => {
    const el = videoElRef.current
    if (!el) return
    setDuration(el.duration || 0)
    if (el.videoWidth) setVideoWidth(el.videoWidth)
  }

  const addThumbnails = async (detected: Scene[]) => {
    for (const sc of detected) {
      try {
        const thumb = await generateThumbnail(INPUT_NAME, sc.start)
        setScenes((prev) =>
          prev.map((p) => (p.id === sc.id ? { ...p, thumbnail: thumb } : p)),
        )
      } catch {
        /* thumbnail is best-effort */
      }
    }
  }

  const handleDetect = async () => {
    if (!duration) {
      setError('Attendi il caricamento dei metadati del video.')
      return
    }
    setError(null)
    setStatus('detecting')
    setProgress(0)
    try {
      const detected = await detectScenes(INPUT_NAME, duration, threshold)
      setScenes(detected)
      await addThumbnails(detected)
      setStatus('ready')
    } catch (e) {
      setError(errMsg(e))
      setStatus('ready')
    }
  }

  const handleAutoMontage = async () => {
    if (!duration) {
      setError('Attendi il caricamento dei metadati del video.')
      return
    }
    setError(null)
    setStatus('detecting')
    setProgress(0)
    try {
      const kept = await autoMontage(INPUT_NAME, duration, DEFAULT_AUTO)
      setScenes(kept)
      await addThumbnails(kept)
      setStatus('ready')
    } catch (e) {
      setError(errMsg(e))
      setStatus('ready')
    }
  }

  const toggleScene = (id: string) =>
    setScenes((prev) =>
      prev.map((s) => (s.id === id ? { ...s, included: !s.included } : s)),
    )

  const moveScene = (index: number, dir: -1 | 1) => {
    setScenes((prev) => {
      const next = [...prev]
      const target = index + dir
      if (target < 0 || target >= next.length) return prev
      const tmp = next[index]!
      next[index] = next[target]!
      next[target] = tmp
      return next
    })
  }

  const handleExport = async () => {
    setError(null)
    setStatus('exporting')
    setProgress(0)
    if (resultUrl) URL.revokeObjectURL(resultUrl)
    setResultUrl(null)
    try {
      const blob = await runExport({
        inputName: INPUT_NAME,
        scenes,
        order: scenes.map((s) => s.id),
        videoWidth,
        logo,
        audio,
        burnSubtitlesSrt:
          burnSubs && cues.length > 0
            ? toSrt(remapCuesToEdit(cues, scenes))
            : null,
        format,
      })
      setResultUrl(URL.createObjectURL(blob))
      setStatus('done')
    } catch (e) {
      setError(errMsg(e))
      setStatus('ready')
    }
  }

  const handleTranscribe = async () => {
    setError(null)
    setStatus('transcribing')
    setProgress(0)
    setSubMsg('Estrazione audio…')
    try {
      const pcm = await extractAudio16k(INPUT_NAME)
      setSubMsg('Caricamento modello Whisper (solo la prima volta)…')
      const result = await transcribe(pcm, duration, 'italian', {
        onDevice: (d) => setSubDevice(d),
        onLoadProgress: (r, file) => {
          setProgress(r)
          setSubMsg(`Download modello: ${file ?? ''}`)
        },
        onTranscribing: () => {
          setProgress(0)
          setSubMsg('Trascrizione in corso…')
        },
      })
      setCues(result)
      setSubMsg(
        result.length
          ? `${result.length} sottotitoli generati.`
          : 'Nessun parlato riconosciuto.',
      )
      setStatus('ready')
    } catch (e) {
      setError(`Sottotitoli: ${errMsg(e)}`)
      setSubMsg('')
      setStatus('ready')
    }
  }

  const handleImportSrt = async (file: File) => {
    const parsed = parseSrt(await file.text())
    if (parsed.length === 0) {
      setError('Il file SRT non contiene sottotitoli validi.')
      return
    }
    setError(null)
    setCues(parsed)
    setSubMsg(`${parsed.length} sottotitoli importati.`)
  }

  const downloadSrt = () => {
    const srt = toSrt(remapCuesToEdit(cues, scenes))
    const url = URL.createObjectURL(
      new Blob([srt], { type: 'application/x-subrip' }),
    )
    const a = document.createElement('a')
    a.href = url
    a.download = 'sottotitoli.srt'
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  const busy =
    status === 'detecting' ||
    status === 'transcribing' ||
    status === 'exporting'
  const includedCount = scenes.filter((s) => s.included).length

  return (
    <main className="min-h-screen bg-neutral-950 text-neutral-100">
      <div className="mx-auto max-w-6xl px-4 py-8">
        <header className="mb-6">
          <h1 className="text-2xl font-semibold tracking-tight">
            AI Video Editor
          </h1>
          <p className="mt-1 text-sm text-neutral-400">
            Riconoscimento scene, taglio/montaggio, logo e audio — tutto nel tuo
            browser. Il video non viene mai caricato su un server.
          </p>
        </header>

        {error && (
          <div className="mb-4 rounded-md border border-red-800 bg-red-950/60 px-4 py-3 text-sm text-red-200">
            {error}
          </div>
        )}

        {/* Step 1: upload */}
        <Section title="1 · Sorgente video">
          <input
            type="file"
            accept="video/*"
            disabled={busy}
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) handleFile(f)
            }}
            className="block w-full text-sm file:mr-4 file:rounded-md file:border-0 file:bg-indigo-600 file:px-4 file:py-2 file:text-sm file:font-medium file:text-white hover:file:bg-indigo-500"
          />
          {videoUrl && (
            <video
              ref={videoElRef}
              src={videoUrl}
              controls
              onLoadedMetadata={onLoadedMetadata}
              className="mt-4 max-h-72 w-full rounded-md bg-black"
            />
          )}
          {videoFile && (
            <p className="mt-2 text-xs text-neutral-400">
              {videoFile.name} · durata {fmt(duration)} · {videoWidth}px
            </p>
          )}
        </Section>

        {/* Step 2: scene detection */}
        {status !== 'idle' && status !== 'loading-ffmpeg' && (
          <Section title="2 · Riconoscimento scene">
            <div className="flex flex-wrap items-center gap-4">
              <label className="text-sm text-neutral-300">
                Sensibilità ({threshold.toFixed(2)})
                <input
                  type="range"
                  min={0.1}
                  max={0.6}
                  step={0.05}
                  value={threshold}
                  disabled={busy}
                  onChange={(e) => setThreshold(parseFloat(e.target.value))}
                  className="ml-3 align-middle"
                />
              </label>
              <button
                onClick={handleDetect}
                disabled={busy || !duration}
                className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium hover:bg-indigo-500 disabled:opacity-40"
              >
                {status === 'detecting' ? 'Analisi…' : 'Rileva scene'}
              </button>
              <button
                onClick={handleAutoMontage}
                disabled={busy || !duration}
                title="Rileva le pause/silenzi e tiene solo le parti parlate"
                className="rounded-md bg-fuchsia-600 px-4 py-2 text-sm font-medium hover:bg-fuchsia-500 disabled:opacity-40"
              >
                ✨ Monta automaticamente
              </button>
              {scenes.length > 0 && (
                <span className="text-sm text-neutral-400">
                  {scenes.length} scene · {includedCount} incluse
                </span>
              )}
            </div>

            {scenes.length > 0 && (
              <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {scenes.map((s, i) => (
                  <li
                    key={s.id}
                    className={`rounded-md border p-2 ${
                      s.included
                        ? 'border-indigo-700 bg-neutral-900'
                        : 'border-neutral-800 bg-neutral-900/40 opacity-60'
                    }`}
                  >
                    {s.thumbnail ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={s.thumbnail}
                        alt={`Scena ${i + 1}`}
                        className="mb-2 h-24 w-full rounded object-cover"
                      />
                    ) : (
                      <div className="mb-2 flex h-24 w-full items-center justify-center rounded bg-neutral-800 text-xs text-neutral-500">
                        no preview
                      </div>
                    )}
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium">Scena {i + 1}</span>
                      <span className="text-neutral-400">
                        {fmt(s.start)}–{fmt(s.end)}
                      </span>
                    </div>
                    <div className="mt-2 flex items-center gap-1">
                      <label className="flex items-center gap-1 text-xs">
                        <input
                          type="checkbox"
                          checked={s.included}
                          onChange={() => toggleScene(s.id)}
                          disabled={busy}
                        />
                        includi
                      </label>
                      <div className="ml-auto flex gap-1">
                        <button
                          onClick={() => moveScene(i, -1)}
                          disabled={busy || i === 0}
                          className="rounded bg-neutral-800 px-2 py-1 text-xs disabled:opacity-30"
                          aria-label="Sposta su"
                        >
                          ↑
                        </button>
                        <button
                          onClick={() => moveScene(i, 1)}
                          disabled={busy || i === scenes.length - 1}
                          className="rounded bg-neutral-800 px-2 py-1 text-xs disabled:opacity-30"
                          aria-label="Sposta giù"
                        >
                          ↓
                        </button>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        )}

        {/* Step 3: logo */}
        {scenes.length > 0 && (
          <Section title="3 · Logo / Watermark">
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={logo.enabled}
                onChange={(e) =>
                  setLogo({ ...logo, enabled: e.target.checked })
                }
              />
              Inserisci logo
            </label>
            {logo.enabled && (
              <div className="mt-3 grid gap-4 sm:grid-cols-2">
                <input
                  type="file"
                  accept="image/png,image/webp,image/jpeg"
                  onChange={(e) =>
                    setLogo({ ...logo, file: e.target.files?.[0] ?? null })
                  }
                  className="text-sm file:mr-3 file:rounded file:border-0 file:bg-neutral-700 file:px-3 file:py-1.5 file:text-white"
                />
                <label className="text-sm">
                  Posizione
                  <select
                    value={logo.position}
                    onChange={(e) =>
                      setLogo({
                        ...logo,
                        position: e.target.value as LogoPosition,
                      })
                    }
                    className="ml-2 rounded bg-neutral-800 px-2 py-1 text-sm"
                  >
                    <option value="top-left">Alto sx</option>
                    <option value="top-right">Alto dx</option>
                    <option value="bottom-left">Basso sx</option>
                    <option value="bottom-right">Basso dx</option>
                    <option value="center">Centro</option>
                  </select>
                </label>
                <label className="text-sm">
                  Dimensione ({logo.scalePercent}%)
                  <input
                    type="range"
                    min={3}
                    max={40}
                    value={logo.scalePercent}
                    onChange={(e) =>
                      setLogo({
                        ...logo,
                        scalePercent: parseInt(e.target.value),
                      })
                    }
                    className="ml-2 align-middle"
                  />
                </label>
                <label className="text-sm">
                  Opacità ({logo.opacity.toFixed(2)})
                  <input
                    type="range"
                    min={0.1}
                    max={1}
                    step={0.05}
                    value={logo.opacity}
                    onChange={(e) =>
                      setLogo({ ...logo, opacity: parseFloat(e.target.value) })
                    }
                    className="ml-2 align-middle"
                  />
                </label>
              </div>
            )}
          </Section>
        )}

        {/* Step 4: audio */}
        {scenes.length > 0 && (
          <Section title="4 · Audio">
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="text-sm">
                Volume originale ({audio.masterVolume.toFixed(2)})
                <input
                  type="range"
                  min={0}
                  max={2}
                  step={0.05}
                  value={audio.masterVolume}
                  onChange={(e) =>
                    setAudio({
                      ...audio,
                      masterVolume: parseFloat(e.target.value),
                    })
                  }
                  className="ml-2 align-middle"
                />
              </label>
              <div className="flex items-center gap-4 text-sm">
                <label className="flex items-center gap-1">
                  <input
                    type="checkbox"
                    checked={audio.fadeIn}
                    onChange={(e) =>
                      setAudio({ ...audio, fadeIn: e.target.checked })
                    }
                  />
                  fade in
                </label>
                <label className="flex items-center gap-1">
                  <input
                    type="checkbox"
                    checked={audio.fadeOut}
                    onChange={(e) =>
                      setAudio({ ...audio, fadeOut: e.target.checked })
                    }
                  />
                  fade out
                </label>
              </div>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-4 text-sm">
              <label className="flex items-center gap-1">
                <input
                  type="checkbox"
                  checked={audio.normalize}
                  onChange={(e) =>
                    setAudio({ ...audio, normalize: e.target.checked })
                  }
                />
                Normalizza volume (loudnorm)
              </label>
              <label className="flex items-center gap-1">
                <input
                  type="checkbox"
                  checked={audio.duck}
                  onChange={(e) =>
                    setAudio({ ...audio, duck: e.target.checked })
                  }
                />
                Abbassa musica sotto la voce (ducking)
              </label>
            </div>

            <label className="mt-4 flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={audio.music.enabled}
                onChange={(e) =>
                  setAudio({
                    ...audio,
                    music: { ...audio.music, enabled: e.target.checked },
                  })
                }
              />
              Aggiungi musica di sottofondo
            </label>
            {audio.music.enabled && (
              <div className="mt-3 grid gap-4 sm:grid-cols-2">
                <input
                  type="file"
                  accept="audio/*"
                  onChange={(e) =>
                    setAudio({
                      ...audio,
                      music: {
                        ...audio.music,
                        file: e.target.files?.[0] ?? null,
                      },
                    })
                  }
                  className="text-sm file:mr-3 file:rounded file:border-0 file:bg-neutral-700 file:px-3 file:py-1.5 file:text-white"
                />
                <label className="text-sm">
                  Volume musica ({audio.music.volume.toFixed(2)})
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={audio.music.volume}
                    onChange={(e) =>
                      setAudio({
                        ...audio,
                        music: {
                          ...audio.music,
                          volume: parseFloat(e.target.value),
                        },
                      })
                    }
                    className="ml-2 align-middle"
                  />
                </label>
              </div>
            )}
          </Section>
        )}

        {/* Step 5: subtitles */}
        {scenes.length > 0 && (
          <Section title="5 · Sottotitoli automatici">
            <div className="flex flex-wrap items-center gap-3">
              <button
                onClick={handleTranscribe}
                disabled={busy}
                className="rounded-md bg-sky-600 px-4 py-2 text-sm font-medium hover:bg-sky-500 disabled:opacity-40"
              >
                {status === 'transcribing'
                  ? 'Trascrizione…'
                  : '🎙️ Genera sottotitoli (Whisper, italiano)'}
              </button>
              <label className="cursor-pointer rounded-md bg-neutral-800 px-3 py-2 text-sm hover:bg-neutral-700">
                Importa .srt
                <input
                  type="file"
                  accept=".srt,.vtt,text/plain"
                  className="hidden"
                  disabled={busy}
                  onChange={(e) => {
                    const f = e.target.files?.[0]
                    if (f) handleImportSrt(f)
                    e.target.value = ''
                  }}
                />
              </label>
              {subDevice && (
                <span className="rounded bg-neutral-800 px-2 py-1 text-xs text-neutral-300">
                  {subDevice === 'webgpu' ? '⚡ GPU (WebGPU)' : '🐢 CPU (WASM)'}
                </span>
              )}
              {subMsg && (
                <span className="text-xs text-neutral-400">{subMsg}</span>
              )}
            </div>
            <p className="mt-2 text-xs text-neutral-500">
              Il modello (~75&nbsp;MB) si scarica alla prima trascrizione e
              resta in cache. I tempi seguono automaticamente il montaggio.
            </p>

            {cues.length > 0 && (
              <>
                <div className="mt-4 max-h-72 space-y-2 overflow-y-auto pr-1">
                  {cues.map((c) => (
                    <div key={c.id} className="flex items-start gap-2">
                      <span className="mt-2 w-28 shrink-0 font-mono text-[11px] text-neutral-500">
                        {fmt(c.start)}–{fmt(c.end)}
                      </span>
                      <input
                        value={c.text}
                        disabled={busy}
                        onChange={(e) =>
                          setCues((prev) =>
                            prev.map((p) =>
                              p.id === c.id
                                ? { ...p, text: e.target.value }
                                : p,
                            ),
                          )
                        }
                        className="w-full rounded bg-neutral-800 px-2 py-1.5 text-sm"
                      />
                      <button
                        onClick={() =>
                          setCues((prev) => prev.filter((p) => p.id !== c.id))
                        }
                        disabled={busy}
                        className="mt-1 rounded bg-neutral-800 px-2 py-1 text-xs hover:bg-red-900"
                        aria-label="Elimina sottotitolo"
                      >
                        ✕
                      </button>
                    </div>
                  ))}
                </div>
                <div className="mt-4 flex flex-wrap items-center gap-4">
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={burnSubs}
                      onChange={(e) => setBurnSubs(e.target.checked)}
                    />
                    Imprimi nel video (burn-in)
                  </label>
                  <button
                    onClick={downloadSrt}
                    className="rounded-md bg-neutral-800 px-3 py-2 text-sm hover:bg-neutral-700"
                  >
                    Scarica .srt
                  </button>
                </div>
              </>
            )}
          </Section>
        )}

        {/* Step 6: export */}
        {scenes.length > 0 && (
          <Section title="6 · Esporta">
            <div className="mb-4 flex flex-wrap items-center gap-4 text-sm">
              <label>
                Formato
                <select
                  value={format.preset}
                  disabled={busy}
                  onChange={(e) =>
                    setFormat({
                      ...format,
                      preset: e.target.value as ExportPresetId,
                    })
                  }
                  className="ml-2 rounded bg-neutral-800 px-2 py-1 text-sm"
                >
                  {EXPORT_PRESETS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </label>
              {format.preset !== 'original' && (
                <label>
                  Adattamento
                  <select
                    value={format.fit}
                    disabled={busy}
                    onChange={(e) =>
                      setFormat({ ...format, fit: e.target.value as FitMode })
                    }
                    className="ml-2 rounded bg-neutral-800 px-2 py-1 text-sm"
                  >
                    <option value="blur">Video intero + sfondo sfocato</option>
                    <option value="crop">Ritaglia per riempire</option>
                  </select>
                </label>
              )}
            </div>
            {format.preset !== 'original' && (
              <p className="mb-4 text-xs text-neutral-500">
                Ricompressione ottimizzata per Instagram: H.264 High, 30 fps,
                max 5&nbsp;Mbit/s, audio AAC 128&nbsp;kbit/s.
              </p>
            )}
            <button
              onClick={handleExport}
              disabled={busy || includedCount === 0}
              className="rounded-md bg-emerald-600 px-5 py-2.5 text-sm font-semibold hover:bg-emerald-500 disabled:opacity-40"
            >
              {status === 'exporting' ? 'Rendering…' : 'Genera video finale'}
            </button>

            {resultUrl && (
              <div className="mt-4">
                <video
                  src={resultUrl}
                  controls
                  className="max-h-80 w-full rounded-md bg-black"
                />
                <a
                  href={resultUrl}
                  download={
                    format.preset === 'original'
                      ? 'ai-edit.mp4'
                      : `ai-edit-${format.preset}.mp4`
                  }
                  className="mt-3 inline-block rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium hover:bg-indigo-500"
                >
                  Scarica MP4
                </a>
              </div>
            )}
          </Section>
        )}

        {/* status bar */}
        {(busy || status === 'loading-ffmpeg') && (
          <div className="fixed inset-x-0 bottom-0 border-t border-neutral-800 bg-neutral-900/95 px-4 py-3 backdrop-blur">
            <div className="mx-auto max-w-6xl">
              <div className="flex items-center justify-between text-xs text-neutral-400">
                <span>
                  {status === 'loading-ffmpeg' && 'Caricamento motore FFmpeg…'}
                  {status === 'detecting' && 'Analisi delle scene…'}
                  {status === 'transcribing' && (subMsg || 'Sottotitoli…')}
                  {status === 'exporting' && 'Rendering del video…'}
                </span>
                <span>{Math.round(progress * 100)}%</span>
              </div>
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded bg-neutral-800">
                <div
                  className="h-full bg-indigo-500 transition-all"
                  style={{ width: `${Math.round(progress * 100)}%` }}
                />
              </div>
              <p className="mt-1 truncate font-mono text-[10px] text-neutral-600">
                {logLine}
              </p>
            </div>
          </div>
        )}
      </div>
    </main>
  )
}

function Section({
  title,
  children,
}: {
  title: string
  children: React.ReactNode
}) {
  return (
    <section className="mb-6 rounded-lg border border-neutral-800 bg-neutral-900/40 p-5">
      <h2 className="mb-4 text-sm font-semibold uppercase tracking-wide text-neutral-300">
        {title}
      </h2>
      {children}
    </section>
  )
}

function errMsg(e: unknown): string {
  if (e instanceof Error) return e.message
  return String(e)
}
