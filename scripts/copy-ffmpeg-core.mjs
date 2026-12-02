// Copies the self-hosted FFmpeg.wasm core files out of node_modules into
// public/ so the editor can load them same-origin (no external CDN, no
// COOP/COEP headers needed). Runs automatically before `dev` and `build`.
import { mkdirSync, copyFileSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const srcDir = join(root, 'node_modules', '@ffmpeg', 'core', 'dist', 'umd')
const destDir = join(root, 'public', 'ffmpeg')

const files = ['ffmpeg-core.js', 'ffmpeg-core.wasm']

if (!existsSync(join(srcDir, files[0]))) {
  console.warn(
    '[copy-ffmpeg-core] @ffmpeg/core not found in node_modules; skipping. Run `npm install`.',
  )
  process.exit(0)
}

mkdirSync(destDir, { recursive: true })
for (const f of files) {
  copyFileSync(join(srcDir, f), join(destDir, f))
}
console.log(`[copy-ffmpeg-core] copied ${files.length} files to public/ffmpeg/`)
