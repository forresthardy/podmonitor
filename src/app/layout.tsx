import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import { appBaseUrl } from '@/lib/env'
import './globals.css'

export const metadata: Metadata = {
  // Canonical-URL base for openGraph and the SEO files; no OG image assets exist yet.
  metadataBase: new URL(appBaseUrl()),
  title: 'Podcap',
  description: 'Listen once, read in minutes, remember forever.',
}

/**
 * Chrome-free root: html/body, globals, and the metadata template only. The reading
 * column lives in the (app) route group and the public canvas in (marketing) — route
 * groups never appear in URLs, so every route keeps its address.
 */
export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}
