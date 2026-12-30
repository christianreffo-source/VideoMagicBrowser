// Root layout used ONLY by the GitHub Pages build of the video editor
// (.github/workflows/pages.yml copies it over src/app/layout.tsx).
// The regular site layout loads the Storyblok SDK, which contains a Server
// Action and therefore cannot be part of a static export.
import type { Metadata } from 'next'
import { Inter } from 'next/font/google'
import '@/app/globals.css'

const inter = Inter({
  variable: '--font-inter',
  subsets: ['latin'],
})

export const metadata: Metadata = {
  title: 'AI Video Editor',
  description: 'Editor video nel browser',
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="it">
      <body className={`${inter.className} antialiased`}>{children}</body>
    </html>
  )
}
