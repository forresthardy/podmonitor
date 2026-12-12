import { eq } from 'drizzle-orm'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getDb } from '@/db/client'
import { episodeInterestMatches, episodes, interests, podcasts, users } from '@/db/schema'
import { confirmMatch, matchEpisodeForAllUsers } from '@/lib/interest-matching/match-service'
import { feedTranscriptCandidatesFor } from '@/lib/transcripts/enqueue-acquisition'
import { resetDatabase } from '../helpers/db'

/**
 * The gap PR #6's review surfaced: scoring an episode into `auto_queued` — or a reader
 * confirming a review-queue item — must actually push the episode into the TRANSCRIPT
 * stage. Interest matching never has a real pg-boss connection here: every call injects a
 * fake `enqueueAcquireTranscript` so these stay fast, deterministic unit-of-behaviour tests
 * (the real queue send is exercised end-to-end by the seed/QA run instead).
 */

// Identical interest/episode text is the confident (score 1.0) auto-queue fixture used by
// tests/unit/interest-scoring.test.ts — no ambiguity to fight with here.
const CONFIDENT_TEXT = 'artificial intelligence agents in production systems'

async function seedUser(email: string): Promise<string> {
  const [user] = await getDb()
    .insert(users)
    .values({ email, passwordHash: 'not-a-real-hash' })
    .returning({ id: users.id })
  if (!user) throw new Error('failed to seed user')
  return user.id
}

async function seedInterest(userId: string, text: string): Promise<string> {
  const [interest] = await getDb().insert(interests).values({ userId, text }).returning({ id: interests.id })
  if (!interest) throw new Error('failed to seed interest')
  return interest.id
}

async function seedEpisode(
  overrides: Partial<typeof episodes.$inferInsert> = {},
): Promise<typeof episodes.$inferSelect> {
  const [podcast] = await getDb()
    .insert(podcasts)
    .values({ feedUrl: `https://feeds.example.com/${crypto.randomUUID()}.xml`, title: 'Test Podcast' })
    .returning()
  if (!podcast) throw new Error('failed to seed podcast')

  const [episode] = await getDb()
    .insert(episodes)
    .values({
      podcastId: podcast.id,
      guid: crypto.randomUUID(),
      title: CONFIDENT_TEXT,
      description: CONFIDENT_TEXT,
      ...overrides,
    })
    .returning()
  if (!episode) throw new Error('failed to seed episode')
  return episode
}

beforeEach(async () => {
  await resetDatabase()
})

describe('feedTranscriptCandidatesFor', () => {
  it('carries the feed transcript URL forward as a candidate', () => {
    expect(feedTranscriptCandidatesFor({ transcriptUrl: 'https://feed.example.com/ep1.vtt' })).toEqual([
      { url: 'https://feed.example.com/ep1.vtt', mimeType: '' },
    ])
  })

  it('is empty when the feed never published a transcript', () => {
    expect(feedTranscriptCandidatesFor({ transcriptUrl: null })).toEqual([])
  })
})

describe('matchEpisodeForAllUsers enqueues transcript acquisition', () => {
  it('enqueues once an episode auto-queues, carrying the feed transcript candidate', async () => {
    const userId = await seedUser('reader@example.com')
    await seedInterest(userId, CONFIDENT_TEXT)
    const episode = await seedEpisode({ transcriptUrl: 'https://feed.example.com/ep.vtt' })
    const enqueueAcquireTranscript = vi.fn(async () => undefined)

    await matchEpisodeForAllUsers(episode.id, { enqueueAcquireTranscript })

    expect(enqueueAcquireTranscript).toHaveBeenCalledOnce()
    expect(enqueueAcquireTranscript).toHaveBeenCalledWith(episode.id, [
      { url: 'https://feed.example.com/ep.vtt', mimeType: '' },
    ])

    const [match] = await getDb()
      .select()
      .from(episodeInterestMatches)
      .where(eq(episodeInterestMatches.episodeId, episode.id))
    expect(match?.decision).toBe('auto_queued')
  })

  it('does not enqueue when every user lands in review or skipped', async () => {
    const userId = await seedUser('reader@example.com')
    await seedInterest(userId, 'celebrity gossip weekly recap entertainment news')
    const episode = await seedEpisode()
    const enqueueAcquireTranscript = vi.fn(async () => undefined)

    await matchEpisodeForAllUsers(episode.id, { enqueueAcquireTranscript })

    expect(enqueueAcquireTranscript).not.toHaveBeenCalled()
  })

  it('does not re-enqueue an episode that already left the discovered state', async () => {
    const userId = await seedUser('reader@example.com')
    await seedInterest(userId, CONFIDENT_TEXT)
    const episode = await seedEpisode({ status: 'transcribing' })
    const enqueueAcquireTranscript = vi.fn(async () => undefined)

    await matchEpisodeForAllUsers(episode.id, { enqueueAcquireTranscript })

    expect(enqueueAcquireTranscript).not.toHaveBeenCalled()
  })

  it('re-checks auto-queue on a replay instead of only firing "the first time"', async () => {
    const userId = await seedUser('reader@example.com')
    await seedInterest(userId, CONFIDENT_TEXT)
    const episode = await seedEpisode()
    const firstEnqueue = vi.fn(async () => undefined)
    await matchEpisodeForAllUsers(episode.id, { enqueueAcquireTranscript: firstEnqueue })
    expect(firstEnqueue).toHaveBeenCalledOnce()

    // A duplicate delivery of the same ingest job re-runs matching. The match row already
    // exists (onConflictDoNothing), but the episode is still `discovered` — pretending the
    // first enqueue never happened is exactly the scenario this second call re-validates.
    const secondEnqueue = vi.fn(async () => undefined)
    await matchEpisodeForAllUsers(episode.id, { enqueueAcquireTranscript: secondEnqueue })
    expect(secondEnqueue).toHaveBeenCalledOnce()
  })
})

describe('confirmMatch enqueues transcript acquisition', () => {
  async function seedReviewMatch(): Promise<{
    userId: string
    episode: typeof episodes.$inferSelect
    matchId: string
  }> {
    const userId = await seedUser('reader@example.com')
    const interestId = await seedInterest(userId, CONFIDENT_TEXT)
    // A borderline episode: the interest is confident, but the row is inserted directly as
    // `review` so the test isn't at the mercy of the scoring thresholds — confirmMatch's
    // enqueue behaviour, not the scorer, is what's under test here.
    const episode = await seedEpisode({ title: 'Weekly roundup', description: 'a brief mention' })
    const [match] = await getDb()
      .insert(episodeInterestMatches)
      .values({ episodeId: episode.id, userId, interestId, score: 0.5, signal: 'cheap', decision: 'review' })
      .returning({ id: episodeInterestMatches.id })
    if (!match) throw new Error('failed to seed review match')
    return { userId, episode, matchId: match.id }
  }

  it('enqueues transcript acquisition for a still-discovered episode', async () => {
    const { userId, episode, matchId } = await seedReviewMatch()
    const enqueueAcquireTranscript = vi.fn(async () => undefined)

    await confirmMatch(userId, matchId, { enqueueAcquireTranscript })

    expect(enqueueAcquireTranscript).toHaveBeenCalledOnce()
    expect(enqueueAcquireTranscript).toHaveBeenCalledWith(episode.id, [])
  })

  it('does not enqueue when the episode already moved past discovered', async () => {
    const { userId, episode, matchId } = await seedReviewMatch()
    await getDb().update(episodes).set({ status: 'transcribing' }).where(eq(episodes.id, episode.id))
    const enqueueAcquireTranscript = vi.fn(async () => undefined)

    await confirmMatch(userId, matchId, { enqueueAcquireTranscript })

    expect(enqueueAcquireTranscript).not.toHaveBeenCalled()
  })
})
