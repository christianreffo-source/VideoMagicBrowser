/**
 * Prefix for the editor's self-hosted static assets (/ffmpeg, /ort, /fonts).
 * Empty on the normal site; set to the repository path (e.g. "/prova") by the
 * GitHub Pages build, where the site is served from a sub-path.
 */
export const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? ''

export function assetUrl(path: string): string {
  return `${BASE_PATH}${path.startsWith('/') ? path : `/${path}`}`
}
