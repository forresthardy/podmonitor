import { beforeEach, describe, expect, it } from 'vitest'
import { getDb } from '@/db/client'
import { appEvents, llmUsage, users } from '@/db/schema'
import { computeStrategyMetrics } from '@/lib/metrics/strategy'
import { recordFirstAppEvent } from '@/lib/telemetry/events'
import { resetDatabase } from '../helpers/db'

/**
 * The aggregation behind `npm run metrics`, against real Postgres. The cohort windows
 * (activation = ever opened a summary; second-week return = any event in days 7-14
 * after signup; cost = trailing 30 days) are what is under test.
 */

const NOW = new Date('2026-12-12T12:00:00Z')

async function seedUser(email: string, createdAt: Date): Promise<string> {
  const [user] = await getDb()
    .insert(users)
    .values({ email, passwordHash: 'not-a-real-hash', createdAt })
    .returning({ id: users.id })
  if (!user) throw new Error('failed to seed user')
  return user.id
}

async function record(
  userId: string,
  name: (typeof appEvents.$inferSelect)['name'],
  occurredAt: Date,
): Promise<void> {
  await getDb().insert(appEvents).values({ userId, name, occurredAt })
}

beforeEach(resetDatabase)

describe('computeStrategyMetrics', () => {
  it('reports zero cohorts and null rates before any signup', async () => {
    const metrics = await computeStrategyMetrics(getDb(), NOW)

    expect(metrics).toMatchObject({
      signups: 0,
      activatedUsers: 0,
      activationRate: null,
      week2Cohort: 0,
      week2Returned: 0,
      week2RetentionRate: null,
      aiCostPerUserLast30DaysUsd: null,
      freeToPaidRate: null,
    })
  })

  it('computes activation as users who opened a summary over all signups', async () => {
    const activated = await seedUser('metrics-activated@example.com', new Date('2026-12-10T00:00:00Z'))
    await seedUser('metrics-quiet@example.com', new Date('2026-12-10T00:00:00Z'))
    await record(activated, 'first_summary_viewed', new Date('2026-12-11T00:00:00Z'))

    const metrics = await computeStrategyMetrics(getDb(), NOW)

    expect(metrics.signups).toBe(2)
    expect(metrics.activatedUsers).toBe(1)
    expect(metrics.activationRate).toBeCloseTo(0.5, 10)
  })

  it('counts second-week return as any event in days 7-14 after signup, cohort = accounts 14+ days old', async () => {
    // 20 days old, active in the second week: counts as returned.
    const returned = await seedUser('metrics-returned@example.com', new Date('2026-11-22T00:00:00Z'))
    await record(returned, 'first_summary_viewed', new Date('2026-11-30T00:00:00Z'))

    // 20 days old, event only in week one: not returned.
    const weekOneOnly = await seedUser('metrics-early@example.com', new Date('2026-11-22T00:00:00Z'))
    await record(weekOneOnly, 'first_summary_viewed', new Date('2026-11-24T00:00:00Z'))

    // 20 days old, silent: not returned.
    await seedUser('metrics-silent@example.com', new Date('2026-11-22T00:00:00Z'))

    // 5 days old: too young for the cohort entirely.
    await seedUser('metrics-young@example.com', new Date('2026-12-07T00:00:00Z'))

    const metrics = await computeStrategyMetrics(getDb(), NOW)

    expect(metrics.week2Cohort).toBe(3)
    expect(metrics.week2Returned).toBe(1)
    expect(metrics.week2RetentionRate).toBeCloseTo(1 / 3, 10)
  })

  it('sums AI cost over the trailing 30 days and reports unpriced calls separately', async () => {
    const user = await seedUser('metrics-cost@example.com', new Date('2026-12-01T00:00:00Z'))
    const db = getDb()

    await db.insert(llmUsage).values([
      { purpose: 'summarize', provider: 'groq', model: 'openai/gpt-oss-120b', promptTokens: 0, completionTokens: 0, estimatedCostUsd: 0.01, latencyMs: 100, createdAt: new Date('2026-12-11T00:00:00Z') },
      { purpose: 'relation', provider: 'groq', model: 'openai/gpt-oss-120b', promptTokens: 0, completionTokens: 0, estimatedCostUsd: 0.005, latencyMs: 50, userId: user, createdAt: new Date('2026-12-11T00:00:00Z') },
      // Inside the window but unpriced: counted as unpriced, not as $0.
      { purpose: 'summarize', provider: 'stub', model: 'stub-model', promptTokens: 10, completionTokens: 10, estimatedCostUsd: null, latencyMs: 10, createdAt: new Date('2026-12-11T00:00:00Z') },
      // Outside the 30-day window: excluded from both.
      { purpose: 'summarize', provider: 'groq', model: 'openai/gpt-oss-120b', promptTokens: 0, completionTokens: 0, estimatedCostUsd: 99, latencyMs: 10, createdAt: new Date('2026-11-01T00:00:00Z') },
    ])

    const metrics = await computeStrategyMetrics(getDb(), NOW)

    expect(metrics.signups).toBe(1)
    expect(metrics.aiCostLast30DaysUsd).toBeCloseTo(0.015, 10)
    expect(metrics.aiCostPerUserLast30DaysUsd).toBeCloseTo(0.015, 10)
    expect(metrics.unpricedUsageCalls30d).toBe(1)
  })

  it('never counts a user twice in the activation numerator', async () => {
    const activated = await seedUser('metrics-once@example.com', new Date('2026-12-01T00:00:00Z'))
    // The once-per-user index keeps first_summary_viewed to one row; other event types
    // for the same user must not inflate the activation numerator either.
    await recordFirstAppEvent(getDb(), { userId: activated, name: 'first_summary_viewed' })
    await record(activated, 'digest_email_sent', new Date('2026-12-03T00:00:00Z'))

    const metrics = await computeStrategyMetrics(getDb(), NOW)

    expect(metrics.activatedUsers).toBe(1)
  })
})
