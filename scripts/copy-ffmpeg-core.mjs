// Copies the editor's self-hosted runtime assets out of node_modules into
// public/ so everything loads same-origin (no external CDN at runtime):
//   - FFmpeg.wasm core          -> public/ffmpeg/
//   - ONNX Runtime Web (Whisper) -> public/ort/
//   - DejaVu Sans font (subtitle burn-in) -> public/fonts/
// Runs automatically before `dev` and `build` (predev / prebuild).
import { mkdirSync, copyFileSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const nm = join(root, 'node_modules')

const groups = [
  {
    src: join(nm, '@ffmpeg', 'core', 'dist', 'umd'),
    dest: join(root, 'public', 'ffmpeg'),
    files: ['ffmpeg-core.js', 'ffmpeg-core.wasm'],
  },
  {
    src: join(nm, 'onnxruntime-web', 'dist'),
    dest: join(root, 'public', 'ort'),
    files: [
      'ort-wasm-simd-threaded.mjs',
      'ort-wasm-simd-threaded.wasm',
      'ort-wasm-simd-threaded.jsep.mjs',
      'ort-wasm-simd-threaded.jsep.wasm',
    ],
  },
  {
    src: join(nm, 'dejavu-fonts-ttf', 'ttf'),
    dest: join(root, 'public', 'fonts'),
    files: ['DejaVuSans.ttf', 'DejaVuSans-Bold.ttf'],
  },
]

let copied = 0
for (const g of groups) {
  const missing = g.files.filter((f) => !existsSync(join(g.src, f)))
  if (missing.length) {
    console.warn(`[copy-assets] missing in ${g.src}: ${missing.join(', ')} (run npm install)`)
    continue
  }
  mkdirSync(g.dest, { recursive: true })
  for (const f of g.files) {
    copyFileSync(join(g.src, f), join(g.dest, f))
    copied++
  }
}
console.log(`[copy-assets] copied ${copied} files into public/`)
