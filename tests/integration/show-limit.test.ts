import { eq } from 'drizzle-orm'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getDb } from '@/db/client'
import { podcasts, users } from '@/db/schema'
import { FREE_SHOW_LIMIT, ShowLimitError } from '@/lib/billing/entitlements'
import { importFeeds } from '@/lib/feeds/import-service'
import { FakeCookieStore } from '../helpers/cookie-store'
import { resetDatabase } from '../helpers/db'

/**
 * The free plan's show limit, enforced in the feed-add service path. In v1 the podcast
 * catalogue is global, so the limit applies to what one import action would *add* —
 * re-importing an existing list consumes nothing. See entitlements.ts.
 */

const { activeStore } = vi.hoisted(() => ({ activeStore: { current: undefined as unknown } }))

vi.mock('next/headers', () => ({ cookies: () => Promise.resolve(activeStore.current) }))

const { POST: register } = await import('@/app/api/auth/register/route')

function jsonRequest(body: unknown): Request {
  return new Request('http://localhost/api', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
}

function feedUrl(n: number): string {
  return `https://feeds.example.com/show-${n}`
}

function feedUrls(count: number, offset = 0): string[] {
  return Array.from({ length: count }, (_, i) => feedUrl(offset + i + 1))
}

/** Registers an account and returns its id; the plan starts free unless told otherwise. */
async function seedUser(email: string, plan: 'free' | 'paid' = 'free'): Promise<string> {
  activeStore.current = new FakeCookieStore()
  const registered = await register(jsonRequest({ email, password: 'a-strong-passphrase' }))
  expect(registered.status).toBe(201)
  if (plan !== 'free') {
    await getDb().update(users).set({ plan }).where(eq(users.email, email))
  }
  const rows = await getDb().select({ id: users.id }).from(users).where(eq(users.email, email))
  const row = rows[0]
  if (!row) throw new Error(`user ${email} not found in test database`)
  return row.id
}

beforeEach(async () => {
  activeStore.current = new FakeCookieStore()
  await resetDatabase()
})

describe('free-plan show limit', () => {
  it(`blocks a free user's import that would add more than ${FREE_SHOW_LIMIT} new shows`, async () => {
    const userId = await seedUser('reader@example.com')

    await expect(importFeeds({ feeds: feedUrls(FREE_SHOW_LIMIT + 1) }, { userId })).rejects.toThrow(
      ShowLimitError,
    )
    // Nothing was inserted: the failed gate leaves the catalogue untouched.
    const rows = await getDb().select().from(podcasts)
    expect(rows).toHaveLength(0)
  })

  it('allows a free user to add up to the limit', async () => {
    const userId = await seedUser('reader@example.com')

    const result = await importFeeds({ feeds: feedUrls(FREE_SHOW_LIMIT) }, { userId })
    expect(result.imported).toHaveLength(FREE_SHOW_LIMIT)
  })

  it('counts only genuinely new feeds — re-importing an existing list consumes nothing', async () => {
    const importerId = await seedUser('paid@example.com', 'paid')
    await importFeeds({ feeds: feedUrls(4) }, { userId: importerId })

    const freeUserId = await seedUser('reader@example.com')
    const result = await importFeeds({ feeds: feedUrls(4) }, { userId: freeUserId })
    expect(result.imported).toHaveLength(0)
    expect(result.skipped).toHaveLength(4)
  })

  it('counts only genuinely new feeds in a batch — existing urls consume nothing', async () => {
    const importerId = await seedUser('paid@example.com', 'paid')
    await importFeeds({ feeds: feedUrls(2) }, { userId: importerId })

    const freeUserId = await seedUser('reader@example.com')
    // 2 already in the catalogue, FREE_SHOW_LIMIT brand-new ones: exactly at the limit, allowed.
    const atLimit = await importFeeds(
      { feeds: [...feedUrls(2), ...feedUrls(FREE_SHOW_LIMIT, 2)] },
      { userId: freeUserId },
    )
    expect(atLimit.imported).toHaveLength(FREE_SHOW_LIMIT)

    // One batch carrying FREE_SHOW_LIMIT + 1 brand-new urls: blocked.
    await expect(
      importFeeds({ feeds: feedUrls(FREE_SHOW_LIMIT + 1, 5) }, { userId: freeUserId }),
    ).rejects.toThrow(ShowLimitError)
  })

  it('allows a paid user beyond the limit', async () => {
    const userId = await seedUser('paid@example.com', 'paid')

    const result = await importFeeds({ feeds: feedUrls(FREE_SHOW_LIMIT + 2) }, { userId })
    expect(result.imported).toHaveLength(FREE_SHOW_LIMIT + 2)
  })

  it('does not gate catalogue-only callers that do not act for a user', async () => {
    // No userId: the poll worker's ingestion and seeding write the catalogue unattributed.
    const result = await importFeeds({ feeds: feedUrls(FREE_SHOW_LIMIT + 5) })
    expect(result.imported).toHaveLength(FREE_SHOW_LIMIT + 5)
  })

  it('surfaces the upgrade message the UI shows', () => {
    const error = new ShowLimitError()
    expect(error.message).toContain('3 shows')
    expect(error.status).toBe(403)
  })
})
