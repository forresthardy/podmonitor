import { eq } from 'drizzle-orm'
import { beforeEach, afterAll, describe, expect, it, vi } from 'vitest'
import { getDb } from '@/db/client'
import { summaries } from '@/db/schema'
import type { LLMProvider } from '@/lib/llm/types'
import { retryAllFailedJobs, retryFailedJob } from '@/lib/ops/retry'
import { getQueueStateCounts } from '@/lib/ops/pipeline-health'
import { getBoss, stopBoss } from '@/queue/boss'
import { handleSummarizeEpisode } from '@/queue/handlers/summarize-episode'
import { QUEUES } from '@/queue/queues'
import { resetDatabase } from '../helpers/db'
import {
  clearPipelineJobs,
  seedEpisode,
  seedPodcast,
  seedTranscript,
  seedUser,
} from '../helpers/pipeline-fixtures'

/**
 * The retry path against a real pg-boss, and the guarantee that a retried job cannot
 * double-run its side effects: the summarize handler must skip users who already have
 * a summary, no matter how the job got re-run (pg-boss retry, ops:retry, backfill).
 */

const VALID_SUMMARY = {
  tldr:
    'The hosts trace how a garage project became an industry giant. ' +
    'They dig into the founders’ early bets on distribution. ' +
    'The episode closes on what the company would do differently today.',
  keyInsights: [
    { text: 'One insight.', context: 'context', timestampSec: 1 },
  ],
  notableQuotes: [{ quote: 'One.', speaker: 'x', timestampSec: 1 }],
  topics: ['topic'],
}

function stubProvider(): LLMProvider {
  return {
    name: 'stub',
    model: 'stub-model',
    complete: vi.fn(async () => ({
      text: JSON.stringify(VALID_SUMMARY),
      usage: { promptTokens: 100, completionTokens: 50 },
    })),
  }
}

/** A job that fails on its single attempt, as a worker crash exhausting retries leaves it. */
async function failOneJob(queue: string, data: object, message: string): Promise<string> {
  const boss = await getBoss()
  const jobId = await boss.send(queue, data, { retryLimit: 0 })
  if (!jobId) throw new Error('failed to enqueue job')
  const [fetched] = await boss.fetch(queue, { includeMetadata: true })
  if (!fetched || fetched.id !== jobId) throw new Error('job was not fetched')
  // Mirrors what pg-boss writes to `output` when a worker throws (verified against 10.1.5).
  await boss.fail(queue, fetched.id, { name: 'Error', message, stack: 'irrelevant' })
  return jobId
}

async function failSummarizeJob(episodeId: string): Promise<string> {
  return failOneJob(QUEUES.summarizeEpisode, { episodeId }, 'provider 500')
}

async function failOneFailedLinkJob(episodeId: string): Promise<string> {
  return failOneJob(QUEUES.linkInsights, { episodeId, summaryId: crypto.randomUUID() }, 'embedding 500')
}

async function countSummaries(episodeId: string): Promise<number> {
  const rows = await getDb()
    .select({ id: summaries.id })
    .from(summaries)
    .where(eq(summaries.episodeId, episodeId))
  return rows.length
}

beforeEach(async () => {
  await resetDatabase()
  await clearPipelineJobs()
})

afterAll(async () => {
  await stopBoss()
})

describe('retryFailedJob', () => {
  it('puts a failed job back in the runnable states', async () => {
    const episode = await seedEpisode(await seedPodcast().then((p) => p.id))
    const jobId = await failSummarizeJob(episode.id)
    const boss = await getBoss()

    await retryFailedJob(boss, QUEUES.summarizeEpisode, jobId)

    const job = await boss.getJobById(QUEUES.summarizeEpisode, jobId)
    expect(job?.state === 'created' || job?.state === 'retry').toBe(true)
  })

  it('refuses to retry a job that is not failed — no double runs', async () => {
    const boss = await getBoss()
    const jobId = await boss.send(QUEUES.summarizeEpisode, { episodeId: crypto.randomUUID() })
    if (!jobId) throw new Error('failed to enqueue job')

    await expect(retryFailedJob(boss, QUEUES.summarizeEpisode, jobId)).rejects.toMatchObject({
      code: 'invalid_input',
    })
  })

  it('rejects queue names outside the pipeline', async () => {
    const boss = await getBoss()
    await expect(
      retryFailedJob(boss, 'someone-elses-queue', crypto.randomUUID()),
    ).rejects.toMatchObject({ code: 'invalid_input' })
  })
})

describe('retry idempotency', () => {
  it('a retried summarize job does not duplicate summaries', async () => {
    await seedUser('reader@example.com')
    const episode = await seedEpisode(await seedPodcast().then((p) => p.id), {
      status: 'transcribing',
    })
    await seedTranscript(episode.id)

    // First run: the summarize handler produced a summary, then the job somehow
    // failed afterward (e.g. a crash between write and enqueue of the next stage).
    const jobId = await failSummarizeJob(episode.id)
    const firstRun = await handleSummarizeEpisode({ episodeId: episode.id }, {
      isFinalAttempt: true,
      provider: stubProvider(),
    })
    expect(firstRun.outcome).toBe('summarized')
    expect(await countSummaries(episode.id)).toBe(1)

    // The operator retries the failed job; the handler re-runs over the same episode.
    const boss = await getBoss()
    await retryFailedJob(boss, QUEUES.summarizeEpisode, jobId)
    const rerun = await handleSummarizeEpisode({ episodeId: episode.id }, {
      isFinalAttempt: true,
      provider: stubProvider(),
    })

    expect(rerun.outcome).toBe('already_present')
    expect(await countSummaries(episode.id)).toBe(1)
  })
})

describe('retryAllFailedJobs', () => {
  it('retries every failed job in a queue in one sweep', async () => {
    const episode = await seedEpisode(await seedPodcast().then((p) => p.id))
    await failSummarizeJob(episode.id)
    await failSummarizeJob(episode.id)
    const boss = await getBoss()

    const result = await retryAllFailedJobs(boss, { queue: QUEUES.summarizeEpisode })

    expect(result.retried).toBe(2)

    const { totals } = await getQueueStateCounts()
    expect(totals.failed).toBe(0)
    expect(totals.created + totals.retry).toBe(2)
  })

  it('leaves other queues untouched when scoped to one queue', async () => {
    const episode = await seedEpisode(await seedPodcast().then((p) => p.id))
    await failSummarizeJob(episode.id)
    await failOneFailedLinkJob(episode.id)
    const boss = await getBoss()

    const result = await retryAllFailedJobs(boss, { queue: QUEUES.summarizeEpisode })

    expect(result.retried).toBe(1)
    const { queues } = await getQueueStateCounts()
    expect(queues.find((q) => q.name === QUEUES.linkInsights)?.states.failed).toBe(1)
  })
})
