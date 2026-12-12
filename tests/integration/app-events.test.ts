import { and, eq } from 'drizzle-orm'
import { beforeEach, describe, expect, it } from 'vitest'
import { getDb } from '@/db/client'
import { appEvents, users } from '@/db/schema'
import { registerUser } from '@/lib/auth/service'
import { recordAppEvent, recordAppEventQuietly, recordFirstAppEvent } from '@/lib/telemetry/events'
import { resetDatabase } from '../helpers/db'

/**
 * The event ledger and its helper, against real Postgres: the once-per-user partial
 * unique index and the repeatable email events are database behaviour, not mockable.
 */

async function seedUser(email: string): Promise<string> {
  const [user] = await getDb()
    .insert(users)
    .values({ email, passwordHash: 'not-a-real-hash' })
    .returning({ id: users.id })
  if (!user) throw new Error('failed to seed user')
  return user.id
}

async function eventRows(userId: string): Promise<(typeof appEvents.$inferSelect)[]> {
  return getDb()
    .select()
    .from(appEvents)
    .where(eq(appEvents.userId, userId))
    .orderBy(appEvents.occurredAt)
}

beforeEach(resetDatabase)

describe('recordAppEvent', () => {
  it('stores the user, name, timestamp, and optional metadata', async () => {
    const userId = await seedUser('events-1@example.com')
    const at = new Date('2026-12-01T10:00:00Z')

    await recordAppEvent(getDb(), {
      userId,
      name: 'digest_email_sent',
      occurredAt: at,
      metadata: { source: 'test' },
    })

    const rows = await eventRows(userId)
    expect(rows).toHaveLength(1)
    expect(rows[0]?.name).toBe('digest_email_sent')
    expect(rows[0]?.occurredAt.toISOString()).toBe(at.toISOString())
    expect(rows[0]?.metadata).toEqual({ source: 'test' })
  })

  it('allows repeatable email events multiple times for the same user', async () => {
    const userId = await seedUser('events-2@example.com')

    await recordAppEvent(getDb(), { userId, name: 'alert_email_sent' })
    await recordAppEvent(getDb(), { userId, name: 'alert_email_sent' })

    const rows = await eventRows(userId)
    expect(rows).toHaveLength(2)
  })

  it('cascades away when the user is deleted', async () => {
    const userId = await seedUser('events-3@example.com')
    await recordAppEvent(getDb(), { userId, name: 'account_created' })

    await getDb().delete(users).where(eq(users.id, userId))

    expect(await eventRows(userId)).toHaveLength(0)
  })
})

describe('recordFirstAppEvent', () => {
  it('inserts once per user and reports false on the repeat', async () => {
    const userId = await seedUser('events-4@example.com')

    const first = await recordFirstAppEvent(getDb(), { userId, name: 'first_summary_viewed' })
    const second = await recordFirstAppEvent(getDb(), { userId, name: 'first_summary_viewed' })

    expect(first).toBe(true)
    expect(second).toBe(false)
    expect(await eventRows(userId)).toHaveLength(1)
  })

  it('tracks each first_* event independently', async () => {
    const userId = await seedUser('events-5@example.com')

    await recordFirstAppEvent(getDb(), { userId, name: 'first_summary_viewed' })
    await recordFirstAppEvent(getDb(), { userId, name: 'first_kb_search' })

    const rows = await eventRows(userId)
    expect(rows.map((row) => row.name).sort()).toEqual(['first_kb_search', 'first_summary_viewed'])
  })

  it('scopes once-per-user to the user, not the table', async () => {
    const userA = await seedUser('events-6a@example.com')
    const userB = await seedUser('events-6b@example.com')

    const a = await recordFirstAppEvent(getDb(), { userId: userA, name: 'first_feed_added' })
    const b = await recordFirstAppEvent(getDb(), { userId: userB, name: 'first_feed_added' })

    expect(a).toBe(true)
    expect(b).toBe(true)
  })
})

describe('recordAppEventQuietly', () => {
  it('never throws when the event cannot be stored', async () => {
    // A user id that satisfies the uuid type but belongs to no row violates the
    // foreign key — the quiet helper must log it and move on.
    await expect(
      recordAppEventQuietly(getDb(), {
        userId: '00000000-0000-4000-8000-000000000000',
        name: 'account_created',
      }),
    ).resolves.toBeUndefined()
  })
})

describe('registration writes the activation-ledger entry', () => {
  it('records account_created for a new signup', async () => {
    const email = 'register-events@example.com'

    const { user } = await registerUser({ email, password: 'correct horse battery staple' })

    const rows = await eventRows(user.id)
    expect(rows).toHaveLength(1)
    expect(rows[0]?.name).toBe('account_created')
  })

  it('does not record anything when the email is already taken', async () => {
    const email = 'register-dupe@example.com'
    await registerUser({ email, password: 'correct horse battery staple' })
    const existing = await getDb()
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.email, email)))
    const userId = existing[0]?.id
    if (!userId) throw new Error('failed to seed user')

    await expect(
      registerUser({ email, password: 'correct horse battery staple' }),
    ).rejects.toMatchObject({ code: 'email_taken' })

    expect(await eventRows(userId)).toHaveLength(1)
  })
})
