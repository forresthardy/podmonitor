import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { FakeCookieStore } from '../helpers/cookie-store'
import { resetDatabase } from '../helpers/db'

/**
 * The public marketing surface: the landing page (anonymous renders, signed-in
 * redirects), pricing content, per-page metadata, and the robots/sitemap rules.
 *
 * `next/headers` is mocked with a FakeCookieStore exactly as the route-handler tests do,
 * so an empty store is a stranger (no database touch at all) and a seeded store is a
 * signed-in reader (real session resolution against the test database).
 */

const { Redirected, activeStore } = vi.hoisted(() => {
  class Redirected extends Error {
    constructor(public readonly url: string) {
      super(`redirect:${url}`)
    }
  }
  return { Redirected, activeStore: { current: undefined as unknown } }
})

vi.mock('next/navigation', () => ({
  redirect: (url: string) => {
    throw new Redirected(url)
  },
}))
vi.mock('next/headers', () => ({ cookies: () => Promise.resolve(activeStore.current) }))

const { default: LandingPage, metadata: landingMetadata } = await import(
  '@/app/(marketing)/page'
)
const { default: PricingPage, metadata: pricingMetadata } = await import(
  '@/app/(marketing)/pricing/page'
)
const { dynamic: landingDynamic } = await import('@/app/(marketing)/page')
const { default: MarketingLayout, dynamic: layoutDynamic } = await import(
  '@/app/(marketing)/layout'
)
const { default: robots } = await import('@/app/robots')
const { default: sitemap } = await import('@/app/sitemap')
const { POST: register } = await import('@/app/api/auth/register/route')

/** The anonymity rule: no founder identity in any public markup or metadata. */
const FORBIDDEN_IDENTIFIERS = ['Forrest', 'Hardy']

function jsonRequest(body: unknown): Request {
  return new Request('http://localhost/api', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
}

async function seedSignedInStore(): Promise<FakeCookieStore> {
  const store = new FakeCookieStore()
  activeStore.current = store
  const response = await register(jsonRequest({ email: 'reader@example.com', password: 'a-strong-passphrase' }))
  expect(response.status).toBe(201)
  return store
}

beforeEach(async () => {
  activeStore.current = new FakeCookieStore()
  await resetDatabase()
})

describe('landing page', () => {
  it('renders for a stranger with hero copy and both CTAs, and no redirect', async () => {
    const markup = renderToStaticMarkup(await LandingPage())

    expect(markup).toContain('Keep up with the shows')
    expect(markup).toContain('Sign in')
    expect(markup).toContain('Create account')
  })

  it('redirects a signed-in reader to the dashboard', async () => {
    await seedSignedInStore()

    await expect(LandingPage()).rejects.toMatchObject({ url: '/dashboard' })
  })

  it('stays dynamic so next build never touches Postgres for it', () => {
    expect(landingDynamic).toBe('force-dynamic')
    expect(layoutDynamic).toBe('force-dynamic')
  })

  it('carries title, description, and openGraph metadata with no personal identity', () => {
    expect(landingMetadata?.title).toBeTruthy()
    expect(landingMetadata?.description).toBeTruthy()
    expect(landingMetadata?.openGraph).toBeTruthy()

    const serialized = JSON.stringify(landingMetadata)
    for (const identifier of FORBIDDEN_IDENTIFIERS) {
      expect(serialized).not.toContain(identifier)
    }
  })

  it('contains no personal identifiers in the rendered markup', async () => {
    const markup = renderToStaticMarkup(await LandingPage())
    for (const identifier of FORBIDDEN_IDENTIFIERS) {
      expect(markup).not.toContain(identifier)
    }
  })
})

describe('marketing layout navigation', () => {
  it('shows auth CTAs to a stranger and an Open app link to a signed-in reader', async () => {
    const anonymous = renderToStaticMarkup(await MarketingLayout({ children: null }))
    expect(anonymous).toContain('Sign in')
    expect(anonymous).not.toContain('Open app')

    await seedSignedInStore()
    const signedIn = renderToStaticMarkup(await MarketingLayout({ children: null }))
    expect(signedIn).toContain('Open app')
  })
})

describe('pricing page', () => {
  it('renders both tiers, the price, the free limit, and the limitations heading', async () => {
    const markup = renderToStaticMarkup(await PricingPage())

    expect(markup).toContain('$15')
    expect(markup).toContain('Free')
    expect(markup).toContain('Paid')
    expect(markup).toContain('Limitations')
    expect(markup).toContain('Up to 3 shows')
    expect(markup).toContain('unlimited shows')
  })

  it('carries metadata with no personal identifiers, in markup or metadata', async () => {
    expect(pricingMetadata?.title).toBeTruthy()
    expect(pricingMetadata?.description).toBeTruthy()
    expect(pricingMetadata?.openGraph).toBeTruthy()

    const markup = renderToStaticMarkup(await PricingPage())
    const serialized = JSON.stringify(pricingMetadata)
    for (const identifier of FORBIDDEN_IDENTIFIERS) {
      expect(markup).not.toContain(identifier)
      expect(serialized).not.toContain(identifier)
    }
  })
})

describe('robots rules', () => {
  it('excludes every app route, including admin and the API, and allows the public pages', () => {
    const rules = robots().rules as { userAgent: string; disallow: string[] }
    expect(rules.userAgent).toBe('*')

    const appRoutes = [
      '/dashboard',
      '/episodes',
      '/summaries',
      '/knowledge',
      '/onboarding',
      '/settings',
      '/admin',
      '/api/',
    ]
    for (const route of appRoutes) {
      expect(rules.disallow).toContain(route)
    }

    for (const path of ['/', '/pricing', '/login', '/register']) {
      expect(rules.disallow).not.toContain(path)
    }
  })

  it('points at the sitemap', () => {
    expect(robots().sitemap).toContain('/sitemap.xml')
  })
})

describe('sitemap', () => {
  it('lists exactly the public pages and no app routes', () => {
    const paths = sitemap().map((entry) => new URL(entry.url as string).pathname)
    expect([...paths].sort()).toEqual(['/', '/login', '/pricing', '/register'])
  })
})
