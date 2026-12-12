import { beforeEach, afterAll, describe, expect, it } from 'vitest'
import { getBoss, stopBoss } from '@/queue/boss'
import { QUEUES } from '@/queue/queues'
import { resetDatabase } from '../helpers/db'
import {
  backdateEpisode,
  clearPipelineJobs,
  seedEpisode,
  seedMatch,
  seedPodcast,
  seedSummary,
  seedTranscript,
  seedUser,
} from '../helpers/pipeline-fixtures'
import {
  getEpisodePipelineStates,
  getPipelineHealth,
  getQueueStateCounts,
  getRecentFailedJobs,
} from '@/lib/ops/pipeline-health'

/**
 * Failure-state visibility against the real pg-boss tables: what the operator sees
 * after a job exhausts its retries, and what per-episode pipeline state reads like.
 * (Retry behaviour itself is covered in pipeline-retry.test.ts.)
 */

beforeEach(async () => {
  await resetDatabase()
  await clearPipelineJobs()
})

afterAll(async () => {
  await stopBoss()
})

/** A job that fails on its single attempt, the way an exhausted-retries failure looks. */
async function failOneJob(queue: string, data: object, message: string): Promise<string> {
  const boss = await getBoss()
  const jobId = await boss.send(queue, data, { retryLimit: 0 })
  if (!jobId) throw new Error('failed to enqueue probe job')

  const [fetched] = await boss.fetch(queue, { includeMetadata: true })
  if (!fetched || fetched.id !== jobId) throw new Error('probe job was not fetched')

  // Mirrors what pg-boss writes to `output` when a worker throws (verified against
  // pg-boss 10.1.5): the error's name, message, and stack.
  await boss.fail(queue, fetched.id, { name: 'Error', message, stack: 'stack-less-test' })
  return jobId
}

describe('queue state counts', () => {
  it('counts a failed job under its queue', async () => {
    await failOneJob(QUEUES.summarizeEpisode, { episodeId: 'none' }, 'boom')

    const { queues, totals } = await getQueueStateCounts()

    const summarize = queues.find((queue) => queue.name === QUEUES.summarizeEpisode)
    expect(summarize?.states.failed).toBe(1)
    expect(summarize?.total).toBe(1)
    expect(totals.failed).toBe(1)
    expect(totals.completed).toBe(0)
  })
})

describe('recent failures', () => {
  it('surfaces the error message and the episode payload', async () => {
    const episode = await seedEpisode(await seedPodcast().then((p) => p.id))
    await failOneJob(
      QUEUES.summarizeEpisode,
      { episodeId: episode.id },
      'transcription service unreachable',
    )

    const failures = await getRecentFailedJobs()
    const failure = failures.find((f) => f.jobId !== undefined && f.queue === QUEUES.summarizeEpisode)

    expect(failure).toBeTruthy()
    expect(failure?.error).toBe('transcription service unreachable')
    expect(failure?.data).toEqual({ episodeId: episode.id })
    expect(typeof failure?.failedAt).toBe('string')
  })
})

describe('per-episode pipeline state', () => {
  it('reports transcript, summary, match counts, and the last job', async () => {
    const user = await seedUser('reader@example.com')
    const podcast = await seedPodcast()
    const episode = await seedEpisode(podcast.id, { status: 'transcribing' })
    await seedTranscript(episode.id)
    await seedMatch(episode.id, user.id)
    await seedSummary(episode.id, user.id)

    // A job naming the episode is how the operator sees what the pipeline last did.
    await failOneJob(QUEUES.summarizeEpisode, { episodeId: episode.id }, 'boom')

    const states = await getEpisodePipelineStates()
    const state = states.find((s) => s.episodeId === episode.id)

    expect(state).toBeTruthy()
    expect(state?.hasTranscript).toBe(true)
    expect(state?.summaryCount).toBe(1)
    expect(state?.matchCount).toBe(1)
    expect(state?.lastJobQueue).toBe(QUEUES.summarizeEpisode)
    expect(state?.lastJobState).toBe('failed')
    expect(state?.failureReason).toBeNull()
  })

  it('shows a failed episode with its reason, but not as stuck', async () => {
    const podcast = await seedPodcast()
    const episode = await seedEpisode(podcast.id, {
      status: 'failed',
      failureReason: 'sidecar unavailable',
    })
    await backdateEpisode(episode.id, 10_000)

    const report = await getPipelineHealth()
    const state = report.episodes.find((s) => s.episodeId === episode.id)

    expect(state?.status).toBe('failed')
    expect(state?.failureReason).toBe('sidecar unavailable')
    expect(state?.stuck).toBeNull()
  })

  it('flags silently-stalled episodes as stuck', async () => {
    const podcast = await seedPodcast()
    const neverMatched = await seedEpisode(podcast.id, { status: 'discovered' })
    await backdateEpisode(neverMatched.id, 24 * 60)

    const stuckTranscribing = await seedEpisode(podcast.id, { status: 'transcribing' })
    await backdateEpisode(stuckTranscribing.id, 24 * 60)

    const report = await getPipelineHealth()
    const stuckById = new Map(report.stuckEpisodes.map((s) => [s.episodeId, s.stuck]))

    expect(stuckById.get(neverMatched.id)).toBe('discovery_stalled')
    expect(stuckById.get(stuckTranscribing.id)).toBe('transcription_overdue')
  })
})
