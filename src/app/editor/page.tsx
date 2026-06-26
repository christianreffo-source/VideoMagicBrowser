import type { Metadata } from 'next'
import VideoEditor from './VideoEditor'

export const metadata: Metadata = {
  title: 'AI Video Editor',
  description:
    'Editor video nel browser con riconoscimento scene, taglio/montaggio, logo e audio. Powered by FFmpeg.wasm.',
}

// Pure client-side tool; never prerendered.
export const dynamic = 'force-dynamic'

export default function EditorPage() {
  return <VideoEditor />
}
