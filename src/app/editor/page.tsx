import type { Metadata } from 'next'
import VideoEditor from './VideoEditor'

export const metadata: Metadata = {
  title: 'AI Video Editor',
  description:
    'Editor video nel browser con riconoscimento scene, taglio/montaggio, logo e audio. Powered by FFmpeg.wasm.',
}

// Pure client-side tool: the page is a static shell, so it can also be
// exported for GitHub Pages.
export default function EditorPage() {
  return <VideoEditor />
}
