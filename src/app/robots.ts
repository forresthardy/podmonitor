import type { MetadataRoute } from 'next'
import { appBaseUrl } from '@/lib/env'

/**
 * Every app route stays out of crawlers — including the admin surface and the whole API.
 * The public pages (`/`, `/pricing`, `/login`, `/register`) are the crawlable surface;
 * anything not listed under Disallow is allowed by protocol, so no explicit Allow is
 * needed for them.
 */
const DISALLOWED = [
  '/dashboard',
  '/episodes',
  '/summaries',
  '/knowledge',
  '/onboarding',
  '/settings',
  '/admin',
  '/api/',
]

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: '*', disallow: DISALLOWED },
    sitemap: `${appBaseUrl()}/sitemap.xml`,
  }
}
