import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { BackfillEnqueuers } from '@/lib/ops/backfill'
import { backfillEpisode, backfillFeed } from '@/lib/ops/backfill'
import { resetDatabase } from '../helpers/db'
import {
  readEpisode,
  seedEpisode,
  seedInsight,
  seedMatch,
  seedPodcast,
  seedSummary,
  seedTranscript,
  seedUser,
} from '../helpers/pipeline-fixtures'

/**
 * Backfill execution against a real database, with the enqueuers injected. What is
 * under test: only missing steps are enqueued, a fully-processed episode gets nothing,
 * and a failed episode is re-opened — the enqueue targets themselves (the idempotent
 * handlers) are covered by their own tests plus the retry idempotency test.
 */

function recordingEnqueuers(): BackfillEnqueuers & { calls: string[] } {
  const calls: string[] = []
  return {
    calls,
    enqueueMatch: vi.fn(async (episodeId: string) => {
      calls.push(`match:${episodeId}`)
    }),
    enqueueAcquireTranscript: vi.fn(async (episodeId: string) => {
      calls.push(`transcript:${episodeId}`)
    }),
    enqueueSummarize: vi.fn(async (episodeId: string) => {
      calls.push(`summary:${episodeId}`)
    }),
    enqueueLinkInsights: vi.fn(async (episodeId: string, summaryId: string) => {
      calls.push(`insights:${episodeId}:${summaryId}`)
    }),
  }
}

beforeEach(async () => {
  await resetDatabase()
})

describe('backfillEpisode', () => {
  it('enqueues only the missing steps for a bare episode', async () => {
    const podcast = await seedPodcast()
    const episode = await seedEpisode(podcast.id, { status: 'failed', failureReason: 'gone' })
    const enqueuers = recordingEnqueuers()

    const result = await backfillEpisode(episode.id, { enqueuers })

    expect(result.steps).toEqual(['match', 'transcript'])
    expect(enqueuers.calls).toEqual([`match:${episode.id}`, `transcript:${episode.id}`])
  })

  it('re-opens a failed episode before enqueueing', async () => {
    const podcast = await seedPodcast()
    const episode = await seedEpisode(podcast.id, { status: 'failed', failureReason: 'gone' })
    const enqueuers = recordingEnqueuers()

    await backfillEpisode(episode.id, { enqueuers })

    const row = await readEpisode(episode.id)
    expect(row.status).toBe('discovered')
    expect(row.failureReason).toBeNull()
  })

  it('does nothing for a fully-processed episode', async () => {
    const user = await seedUser('reader@example.com')
    const podcast = await seedPodcast()
    const episode = await seedEpisode(podcast.id, { status: 'summarized' })
    await seedTranscript(episode.id)
    await seedMatch(episode.id, user.id)
    const summary = await seedSummary(episode.id, user.id)
    await seedInsight(episode.id, user.id, summary.id)
    const enqueuers = recordingEnqueuers()

    const result = await backfillEpisode(episode.id, { enqueuers })

    expect(result.steps).toEqual([])
    expect(enqueuers.calls).toEqual([])
  })

  it('summarizes only when a transcript exists but a matched user lacks a summary', async () => {
    const user = await seedUser('reader@example.com')
    const podcast = await seedPodcast()

    const noTranscript = await seedEpisode(podcast.id)
    await seedMatch(noTranscript.id, user.id)
    const enqueuersWithoutTranscript = recordingEnqueuers()
    const resultWithout = await backfillEpisode(noTranscript.id, {
      enqueuers: enqueuersWithoutTranscript,
    })
    expect(resultWithout.steps).toEqual(['transcript'])

    const withTranscript = await seedEpisode(podcast.id)
    await seedTranscript(withTranscript.id)
    await seedMatch(withTranscript.id, user.id)
    const enqueuersWith = recordingEnqueuers()
    const resultWith = await backfillEpisode(withTranscript.id, { enqueuers: enqueuersWith })
    expect(resultWith.steps).toEqual(['summary'])
    expect(enqueuersWith.calls).toEqual([`summary:${withTranscript.id}`])
  })

  it('links insights for summaries that never linked', async () => {
    const user = await seedUser('reader@example.com')
    const podcast = await seedPodcast()
    const episode = await seedEpisode(podcast.id, { status: 'summarized' })
    await seedTranscript(episode.id)
    await seedMatch(episode.id, user.id)
    const summary = await seedSummary(episode.id, user.id)
    const enqueuers = recordingEnqueuers()

    const result = await backfillEpisode(episode.id, { enqueuers })

    expect(result.steps).toEqual(['insights'])
    expect(enqueuers.calls).toEqual([`insights:${episode.id}:${summary.id}`])
  })

  it('throws not_found for an unknown episode', async () => {
    await expect(
      backfillEpisode(crypto.randomUUID(), { enqueuers: recordingEnqueuers() }),
    ).rejects.toMatchObject({ code: 'not_found' })
  })
})

describe('backfillFeed', () => {
  it('plans every episode of the feed independently', async () => {
    const user = await seedUser('reader@example.com')
    const podcast = await seedPodcast()
    const bare = await seedEpisode(podcast.id)
    const done = await seedEpisode(podcast.id, { status: 'summarized' })
    await seedTranscript(done.id)
    await seedMatch(done.id, user.id)
    const summary = await seedSummary(done.id, user.id)
    await seedInsight(done.id, user.id, summary.id)
    const enqueuers = recordingEnqueuers()

    const results = await backfillFeed(podcast.id, { enqueuers })

    expect(results).toHaveLength(2)
    const byEpisode = new Map(results.map((r) => [r.episodeId, r.steps]))
    expect(byEpisode.get(bare.id)).toEqual(['match', 'transcript'])
    expect(byEpisode.get(done.id)).toEqual([])
  })
})
