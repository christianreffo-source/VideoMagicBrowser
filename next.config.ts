import type { NextConfig } from 'next'

// GITHUB_PAGES=true builds a static export of the video editor only, served
// from https://<owner>.github.io/<repo>/ (see .github/workflows/pages.yml).
const githubPages = process.env.GITHUB_PAGES === 'true'
const basePath = process.env.NEXT_PUBLIC_BASE_PATH || ''

const nextConfig: NextConfig = {
  ...(githubPages
    ? { output: 'export' as const, basePath, trailingSlash: true }
    : {}),
  images: {
    // GitHub Pages has no image optimization server.
    unoptimized: githubPages,
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '**.storyblok.com',
        port: '',
        pathname: '/f/**',
      },
    ],
  },
  /* config options here */
  // Response headers need a server; a static export cannot set them.
  ...(githubPages
    ? {}
    : {
        async headers() {
          return [
            {
              source: '/(.*)',
              headers: [
                {
                  key: 'Content-Security-Policy',
                  value: `frame-ancestors 'self' https://app.storyblok.com`,
                },
              ],
            },
          ]
        },
      }),
  // transformers.js (Whisper subtitles in /editor) runs only in the browser;
  // keep its Node-only backends out of the client bundle.
  webpack: (config) => {
    config.resolve.alias = {
      ...config.resolve.alias,
      sharp$: false,
      'onnxruntime-node$': false,
    }
    return config
  },
  // IMPORTANT: this makes all content public, including draft content.
  // The SDK requires the access token to be exposed to the client.
  env: {
    STORYBLOK_DELIVERY_API_TOKEN: process.env.STORYBLOK_DELIVERY_API_TOKEN,
    STORYBLOK_API_BASE_URL: process.env.STORYBLOK_API_BASE_URL,
  },
}

export default nextConfig
