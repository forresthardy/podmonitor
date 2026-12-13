import type { MetadataRoute } from 'next'
import { appBaseUrl } from '@/lib/env'

/**
 * Exactly the crawlable public pages — no app routes. New public pages join this list
 * and robots.ts deliberately together.
 */
const PUBLIC_PATHS = ['/', '/pricing', '/login', '/register'] as const

export default function sitemap(): MetadataRoute.Sitemap {
  const base = appBaseUrl()
  return PUBLIC_PATHS.map((path) => ({
    url: `${base}${path}`,
    lastModified: new Date(),
  }))
}
