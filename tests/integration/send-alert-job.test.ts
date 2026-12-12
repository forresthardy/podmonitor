import { and, eq, isNull } from 'drizzle-orm'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getDb } from '@/db/client'
import { alertEmails, episodeInterestMatches, episodes, podcasts, users, appEvents } from '@/db/schema'
import { handleSendAlert } from '@/lib/alerts/service'
import type { EmailProvider } from '@/lib/email/types'
import { resetDatabase } from '../helpers/db'

/**
 * The match-alert job against a real database with a stubbed email provider. What is
 * under test is batching (many unsent matches, one email), the per-user daily rate
 * limit, and the sent-ledger that makes a re-delivered job a no-op. The renderer
 * itself is covered by `tests/unit/alert-render.test.ts`.
 */

function stubProvider(): EmailProvider & { send: ReturnType<typeof vi.fn> } {
  return {
    name: 'stub',
    send: vi.fn(async () => ({ id: 'stub-message-id' })),
  }
}

async function seedUser(email: string, overrides: Partial<typeof users.$inferInsert> = {}) {
  const [user] = await getDb()
    .insert(users)
    .values({ email, passwordHash: 'not-a-real-hash', ...overrides })
    .returning()
  if (!user) throw new Error('failed to seed user')
  return user
}

async function seedMatch(
  userId: string,
  decision: 'auto_queued' | 'review',
  options: {
    episodeTitle?: string
    alertedAt?: Date
    createdAt?: Date
  } = {},
): Promise<{ matchId: string; episodeId: string }> {
  const db = getDb()
  const title = options.episodeTitle ?? 'The Standard Oil Episode'

  const [podcast] = await db
    .insert(podcasts)
    .values({ feedUrl: `https://feeds.example.com/${crypto.randomUUID()}.xml`, title: 'Acquired' })
    .returning()
  if (!podcast) throw new Error('failed to seed podcast')

  const [episode] = await db
    .insert(episodes)
    .values({
      podcastId: podcast.id,
      guid: crypto.randomUUID(),
      title,
      status: 'summarized',
    })
    .returning()
  if (!episode) throw new Error('failed to seed episode')

  const [match] = await db
    .insert(episodeInterestMatches)
    .values({
      episodeId: episode.id,
      userId,
      score: 0.8,
      signal: 'cheap',
      decision,
      alertedAt: options.alertedAt ?? null,
      createdAt: options.createdAt,
    })
    .returning()
  if (!match) throw new Error('failed to seed match')

  return { matchId: match.id, episodeId: episode.id }
}

async function unalertedMatchCount(userId: string): Promise<number> {
  const rows = await getDb()
    .select({ id: episodeInterestMatches.id })
    .from(episodeInterestMatches)
    .where(
      and(
        eq(episodeInterestMatches.userId, userId),
        isNull(episodeInterestMatches.alertedAt),
      ),
    )
  return rows.length
}

beforeEach(async () => {
  await resetDatabase()
})

describe('handleSendAlert', () => {
  it('batches every unsent auto-queued match into one email and marks them alerted', async () => {
    const user = await seedUser('a@example.com', { alertEmailsOptIn: true })
    const first = await seedMatch(user.id, 'auto_queued')
    const second = await seedMatch(user.id, 'auto_queued', {
      episodeTitle: 'Pricing power in SaaS',
    })
    const provider = stubProvider()

    const result = await handleSendAlert(
      { userId: user.id },
      { provider, appUrl: 'https://app.example.com' },
    )

    expect(result.outcome).toBe('sent')
    expect(result.matchCount).toBe(2)
    expect(provider.send).toHaveBeenCalledTimes(1)
    expect(provider.send).toHaveBeenCalledWith(
      expect.objectContaining({
        to: user.email,
        subject: '2 new episodes matching your interests',
      }),
    )
    // Batching means both episode titles appear in that one email.
    const sent = provider.send.mock.calls[0]?.[0]
    expect(sent?.html).toContain('The Standard Oil Episode')
    expect(sent?.html).toContain('Pricing power in SaaS')

    // The sent-ledger: one alert_emails row, both matches marked alerted.
    const ledger = await getDb().select().from(alertEmails).where(eq(alertEmails.userId, user.id))
    expect(ledger).toHaveLength(1)
    expect(ledger[0]?.matchCount).toBe(2)
    expect(ledger[0]?.episodeIds.sort()).toEqual([first.episodeId, second.episodeId].sort())

    const stored = await getDb()
      .select({ alertedAt: episodeInterestMatches.alertedAt })
      .from(episodeInterestMatches)
      .where(eq(episodeInterestMatches.userId, user.id))
    expect(stored.every((row) => row.alertedAt !== null)).toBe(true)

    // Send-ledger event: type only, never content.
    const events = await getDb().select().from(appEvents).where(eq(appEvents.userId, user.id))
    expect(events).toHaveLength(1)
    expect(events[0]?.name).toBe('alert_email_sent')
  })

  it('alerts only auto_queued matches — review and dismissed decisions stay out', async () => {
    const user = await seedUser('a@example.com', { alertEmailsOptIn: true })
    await seedMatch(user.id, 'auto_queued')
    await seedMatch(user.id, 'review', { episodeTitle: 'Borderline AI agents episode' })
    const provider = stubProvider()

    const result = await handleSendAlert({ userId: user.id }, { provider })

    expect(result.outcome).toBe('sent')
    expect(result.matchCount).toBe(1)
    const sent = provider.send.mock.calls[0]?.[0]
    expect(sent?.html).not.toContain('Borderline AI agents episode')
  })

  it('is idempotent: a re-delivered job finds nothing unsent and sends nothing', async () => {
    const user = await seedUser('a@example.com', { alertEmailsOptIn: true })
    await seedMatch(user.id, 'auto_queued')
    const provider = stubProvider()

    await handleSendAlert({ userId: user.id }, { provider })
    const replay = await handleSendAlert({ userId: user.id }, { provider })

    expect(replay).toMatchObject({ outcome: 'no_matches', userId: user.id })
    expect(provider.send).toHaveBeenCalledTimes(1)
    expect(await getDb().select().from(alertEmails)).toHaveLength(1)
  })

  it('never sends more than 3 alert emails per user per day and reports the rest', async () => {
    const user = await seedUser('a@example.com', { alertEmailsOptIn: true })
    const provider = stubProvider()
    const context = { provider, appUrl: 'https://app.example.com' }

    for (let round = 0; round < 3; round += 1) {
      await seedMatch(user.id, 'auto_queued', { episodeTitle: `Round ${round} episode` })
      const result = await handleSendAlert({ userId: user.id }, context)
      expect(result.outcome).toBe('sent')
    }

    // A fourth match inside the same 24h window hits the cap.
    await seedMatch(user.id, 'auto_queued', { episodeTitle: 'Round 3 episode' })
    const capped = await handleSendAlert({ userId: user.id }, context)

    expect(capped.outcome).toBe('rate_limited')
    expect(provider.send).toHaveBeenCalledTimes(3)
    // The capped match is not dropped — it stays unalerted for the next window.
    expect(await unalertedMatchCount(user.id)).toBe(1)

    // A day later the same job sends it.
    const tomorrow = new Date(Date.now() + 25 * 60 * 60 * 1000)
    const next = await handleSendAlert({ userId: user.id }, { ...context, now: tomorrow })
    expect(next.outcome).toBe('sent')
    expect(provider.send).toHaveBeenCalledTimes(4)
  })

  it('counts only the rolling 24h window, not the whole ledger', async () => {
    const user = await seedUser('a@example.com', { alertEmailsOptIn: true })
    const provider = stubProvider()
    const now = new Date('2026-12-12T12:00:00.000Z')
    const yesterday = new Date(now.getTime() - 25 * 60 * 60 * 1000)

    // Three alerts yesterday sit outside today's window...
    for (let round = 0; round < 3; round += 1) {
      await seedMatch(user.id, 'auto_queued', { episodeTitle: `Yesterday ${round}` })
      await handleSendAlert({ userId: user.id }, { provider, now: yesterday })
    }
    // ...so a fourth alert today still goes out.
    await seedMatch(user.id, 'auto_queued', { episodeTitle: 'Today episode' })
    const result = await handleSendAlert({ userId: user.id }, { provider, now })

    expect(result.outcome).toBe('sent')
    expect(provider.send).toHaveBeenCalledTimes(4)
  })

  it('renders the exact email in dry-run mode without sending or writing the ledger', async () => {
    const user = await seedUser('a@example.com', { alertEmailsOptIn: true })
    await seedMatch(user.id, 'auto_queued')
    const provider = stubProvider()
    const previous = process.env.DIGEST_DRY_RUN
    process.env.DIGEST_DRY_RUN = 'true'
    try {
      const result = await handleSendAlert(
        { userId: user.id },
        { provider, appUrl: 'https://app.example.com' },
      )

      expect(result.outcome).toBe('dry_run')
      expect(result.rendered?.subject).toBe('New episode matching your interests')
      expect(provider.send).not.toHaveBeenCalled()
      expect(await getDb().select().from(alertEmails)).toHaveLength(0)
    } finally {
      if (previous === undefined) delete process.env.DIGEST_DRY_RUN
      else process.env.DIGEST_DRY_RUN = previous
    }
  })

  it('reports a deleted user as done rather than retrying forever', async () => {
    const provider = stubProvider()

    const result = await handleSendAlert({ userId: crypto.randomUUID() }, { provider })

    expect(result.outcome).toBe('user_missing')
    expect(provider.send).not.toHaveBeenCalled()
  })

  it('rejects a malformed payload', async () => {
    await expect(handleSendAlert({ userId: 'not-a-uuid' }, {})).rejects.toThrow()
  })
})
