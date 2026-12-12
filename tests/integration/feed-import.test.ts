import { beforeEach, describe, expect, it, vi } from 'vitest'
import { eq } from 'drizzle-orm'
import { getDb } from '@/db/client'
import { podcasts } from '@/db/schema'
import { MAX_IMPORT_FEEDS } from '@/lib/feeds/opml'
import { FakeCookieStore } from '../helpers/cookie-store'
import { resetDatabase } from '../helpers/db'

/**
 * OPML import end to end: preview route (parse + duplicate flags) and the bulk-subscribe
 * route (insert + idempotent re-run). The queue enqueue is mocked — which podcasts exist
 * is the behaviour under test, and the poll worker's ingestion is covered by
 * feed-ingestion.test.ts.
 */
const { enqueuePollFeeds, activeStore } = vi.hoisted(() => ({
  enqueuePollFeeds: { current: undefined as ((...args: unknown[]) => Promise<void>) | undefined },
  activeStore: { current: undefined as unknown },
}))

vi.mock('@/lib/feeds/enqueue-poll', () => ({
  enqueuePollFeeds: (...args: unknown[]) => enqueuePollFeeds.current?.(...args),
}))
vi.mock('next/headers', () => ({ cookies: () => Promise.resolve(activeStore.current) }))

const { POST: previewRoute } = await import('@/app/api/feeds/import/preview/route')
const { POST: importRoute } = await import('@/app/api/feeds/import/route')
const { POST: registerRoute } = await import('@/app/api/auth/register/route')

function jsonRequest(body: unknown, path = 'http://localhost/api'): Request {
  return new Request(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
}

const ACQUIRED = 'https://feeds.transistor.fm/acquired'
const HUBERMAN = 'https://feeds.megaphone.fm/hubermanlab'
const LENNY = 'https://api.substack.com/feed/podcast/10845.rss'

const OPML_BODY =
  '<?xml version="1.0"?><opml version="2.0"><body>' +
  '<outline text="Acquired" xmlUrl="https://feeds.transistor.fm/acquired"/>' +
  '<outline text="Huberman Lab" xmlUrl="https://feeds.megaphone.fm/hubermanlab"/>' +
  '<outline text="broken"/>' +
  '</body></opml>'

beforeEach(async () => {
  await resetDatabase()
  enqueuePollFeeds.current = vi.fn(async () => undefined)
  // A fresh signed-in reader per test: the routes read the session through `next/headers`,
  // so the store must actually carry a registered session for the 200/201 paths.
  const store = new FakeCookieStore()
  activeStore.current = store
  const registered = await registerRoute(
    jsonRequest({ email: 'reader@example.com', password: 'a-strong-passphrase' }),
  )
  expect(registered.status).toBe(201)
})

describe('POST /api/feeds/import/preview', () => {
  it('requires an authenticated reader', async () => {
    activeStore.current = new FakeCookieStore()
    const response = await previewRoute(jsonRequest({ opml: OPML_BODY }))
    expect(response.status).toBe(401)
  })

  it('returns parsed shows with duplicate flags and the invalid count', async () => {
    await getDb().insert(podcasts).values({ feedUrl: ACQUIRED, title: 'Acquired' })

    const response = await previewRoute(jsonRequest({ opml: OPML_BODY }))
    expect(response.status).toBe(200)

    const body = await response.json()
    expect(body.shows).toEqual([
      { feedUrl: ACQUIRED, title: 'Acquired', alreadySubscribed: true },
      { feedUrl: HUBERMAN, title: 'Huberman Lab', alreadySubscribed: false },
    ])
    expect(body.invalidCount).toBe(1)
  })

  it('rejects a body that is not OPML with a 400 and a readable message', async () => {
    const response = await previewRoute(jsonRequest({ opml: '<html>login page</html>' }))
    expect(response.status).toBe(400)
    const body = await response.json()
    expect(body.error.code).toBe('invalid_input')
    expect(body.error.message).toMatch(/OPML/i)
  })

  it('rejects an import over the per-import cap before touching the database', async () => {
    const overCap = Array.from(
      { length: MAX_IMPORT_FEEDS + 1 },
      (_, i) => `<outline text="S${i}" xmlUrl="https://example.com/${i}.rss"/>`,
    ).join('')
    const response = await previewRoute(
      jsonRequest({ opml: `<opml version="2.0"><body>${overCap}</body></opml>` }),
    )

    expect(response.status).toBe(400)
    expect((await response.json()).error.message).toMatch(/500/)
    expect(await getDb().select().from(podcasts)).toHaveLength(0)
  })
})

describe('POST /api/feeds/import', () => {
  it('requires an authenticated reader', async () => {
    activeStore.current = new FakeCookieStore()
    const response = await importRoute(jsonRequest({ feeds: [ACQUIRED] }))
    expect(response.status).toBe(401)
  })

  it('bulk-subscribes the confirmed feeds and reports imported vs skipped', async () => {
    const response = await importRoute(jsonRequest({ feeds: [ACQUIRED, HUBERMAN, 'not-a-url'] }))
    expect(response.status).toBe(201)

    const body = await response.json()
    expect(body.imported).toEqual([ACQUIRED, HUBERMAN])
    expect(body.skipped).toEqual([])
    expect(body.invalid).toEqual(['not-a-url'])

    const rows = await getDb().select().from(podcasts)
    expect(rows.map((row) => row.feedUrl).sort()).toEqual([ACQUIRED, HUBERMAN].sort())
    expect(enqueuePollFeeds.current).toHaveBeenCalledOnce()
  })

  it('is idempotent: a re-run of the same list reports everything as skipped', async () => {
    await importRoute(jsonRequest({ feeds: [ACQUIRED] }))
    const second = await importRoute(jsonRequest({ feeds: [ACQUIRED] }))

    expect(second.status).toBe(201)
    const body = await second.json()
    expect(body.imported).toEqual([])
    expect(body.skipped).toEqual([ACQUIRED])

    const rows = await getDb().select().from(podcasts).where(eq(podcasts.feedUrl, ACQUIRED))
    expect(rows).toHaveLength(1)
  })

  it('does not enqueue a poll when nothing new was imported', async () => {
    await getDb().insert(podcasts).values({ feedUrl: ACQUIRED, title: 'Acquired' })

    await importRoute(jsonRequest({ feeds: [ACQUIRED] }))

    expect(enqueuePollFeeds.current).not.toHaveBeenCalled()
  })

  it('rejects an empty or malformed body with a 400', async () => {
    const response = await importRoute(jsonRequest({ feeds: [] }))
    expect(response.status).toBe(400)
    expect((await response.json()).error.code).toBe('invalid_input')
  })

  it('rejects an import over the cap with a 400 and inserts nothing', async () => {
    const overCap = Array.from({ length: MAX_IMPORT_FEEDS + 1 }, (_, i) => `https://example.com/${i}.rss`)
    const response = await importRoute(jsonRequest({ feeds: overCap }))

    expect(response.status).toBe(400)
    expect((await response.json()).error.message).toMatch(/500/)
    expect(await getDb().select().from(podcasts)).toHaveLength(0)
  })

  it('keeps the seed shows intact: importing one of them skips, never overwrites', async () => {
    await getDb().insert(podcasts).values({ feedUrl: LENNY, title: "Lenny's Podcast" })

    const response = await importRoute(jsonRequest({ feeds: [LENNY] }))
    const body = await response.json()

    expect(body.imported).toEqual([])
    expect(body.skipped).toEqual([LENNY])
    const [row] = await getDb().select().from(podcasts).where(eq(podcasts.feedUrl, LENNY))
    expect(row?.title).toBe("Lenny's Podcast")
  })
})
