import { eq } from 'drizzle-orm'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getDb } from '@/db/client'
import { episodeInterestMatches, episodes, interests, podcasts, users } from '@/db/schema'
import { matchEpisodeForAllUsers } from '@/lib/interest-matching/match-service'
import { resetDatabase } from '../helpers/db'

/**
 * The alert-enqueue side of interest matching: a run that creates a new auto-queued
 * match for an opted-in user schedules one debounced alert job; opt-outs, borderline
 * (review) matches, and replays that change nothing schedule none. Scoring math lives
 * in `tests/unit/interest-scoring.test.ts`; delivery in `tests/integration/send-alert-job.test.ts`.
 */

/** Title and interest share enough words to clear the auto-queue threshold. */
const STRONG_INTEREST = 'the standard oil episode'
/** Overlap lands in the review band, not auto-queue — see tests/unit/interest-scoring.test.ts. */
const AMBIGUOUS_INTEREST = 'artificial intelligence agents in production systems'
const AMBIGUOUS_EPISODE = {
  title: 'Weekly roundup on artificial intelligence agents',
  description: 'A brief mention of artificial intelligence trends this week.',
}

async function seedUserWithInterest(
  email: string,
  interestText: string,
  options: { alertEmailsOptIn?: boolean } = {},
): Promise<{ userId: string }> {
  const [user] = await getDb()
    .insert(users)
    .values({ email, passwordHash: 'not-a-real-hash', alertEmailsOptIn: options.alertEmailsOptIn ?? false })
    .returning()
  if (!user) throw new Error('failed to seed user')

  await getDb().insert(interests).values({ userId: user.id, text: interestText })
  return { userId: user.id }
}

async function seedEpisode(title: string, description: string): Promise<string> {
  const [podcast] = await getDb()
    .insert(podcasts)
    .values({ feedUrl: `https://feeds.example.com/${crypto.randomUUID()}.xml`, title: 'Acquired' })
    .returning()
  if (!podcast) throw new Error('failed to seed podcast')

  const [episode] = await getDb()
    .insert(episodes)
    .values({ podcastId: podcast.id, guid: crypto.randomUUID(), title, description })
    .returning()
  if (!episode) throw new Error('failed to seed episode')
  return episode.id
}

beforeEach(async () => {
  await resetDatabase()
})

describe('matchEpisodeForAllUsers alert enqueueing', () => {
  it('schedules one debounced alert job for an opted-in user with a new auto-queued match', async () => {
    const { userId } = await seedUserWithInterest('a@example.com', STRONG_INTEREST, {
      alertEmailsOptIn: true,
    })
    const episodeId = await seedEpisode('The Standard Oil Episode', 'Rockefeller and refining.')
    const enqueueAlertEmail = vi.fn().mockResolvedValue(undefined)

    await matchEpisodeForAllUsers(episodeId, {
      enqueueAcquireTranscript: vi.fn().mockResolvedValue(undefined),
      enqueueAlertEmail,
    })

    expect(enqueueAlertEmail).toHaveBeenCalledTimes(1)
    expect(enqueueAlertEmail).toHaveBeenCalledWith(userId)
  })

  it('schedules nothing for an opted-out user even on a strong match', async () => {
    const { userId } = await seedUserWithInterest('b@example.com', STRONG_INTEREST, {
      alertEmailsOptIn: false,
    })
    const episodeId = await seedEpisode('The Standard Oil Episode', 'Rockefeller and refining.')
    const enqueueAlertEmail = vi.fn().mockResolvedValue(undefined)

    await matchEpisodeForAllUsers(episodeId, {
      enqueueAcquireTranscript: vi.fn().mockResolvedValue(undefined),
      enqueueAlertEmail,
    })

    expect(enqueueAlertEmail).not.toHaveBeenCalled()
    // The match itself is still recorded; only the notification is suppressed.
    const matches = await getDb()
      .select({ decision: episodeInterestMatches.decision })
      .from(episodeInterestMatches)
      .where(eq(episodeInterestMatches.userId, userId))
    expect(matches.map((row) => row.decision)).toEqual(['auto_queued'])
  })

  it('schedules nothing for a borderline match that landed in review', async () => {
    await seedUserWithInterest('c@example.com', AMBIGUOUS_INTEREST, { alertEmailsOptIn: true })
    const episodeId = await seedEpisode(AMBIGUOUS_EPISODE.title, AMBIGUOUS_EPISODE.description)
    const enqueueAlertEmail = vi.fn().mockResolvedValue(undefined)

    await matchEpisodeForAllUsers(episodeId, {
      enqueueAcquireTranscript: vi.fn().mockResolvedValue(undefined),
      enqueueAlertEmail,
    })

    expect(enqueueAlertEmail).not.toHaveBeenCalled()
  })

  it('does not re-schedule on a replay that found the match already recorded', async () => {
    const { userId } = await seedUserWithInterest('d@example.com', STRONG_INTEREST, {
      alertEmailsOptIn: true,
    })
    const episodeId = await seedEpisode('The Standard Oil Episode', 'Rockefeller and refining.')
    const context = {
      enqueueAcquireTranscript: vi.fn().mockResolvedValue(undefined),
      enqueueAlertEmail: vi.fn().mockResolvedValue(undefined),
    }

    await matchEpisodeForAllUsers(episodeId, context)
    await matchEpisodeForAllUsers(episodeId, context)

    // A retried ingest job must not spam a second alert for the same episode.
    expect(context.enqueueAlertEmail).toHaveBeenCalledTimes(1)
    expect(context.enqueueAlertEmail).toHaveBeenCalledWith(userId)
  })
})
