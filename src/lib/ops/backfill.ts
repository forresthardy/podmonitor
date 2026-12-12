import { eq } from 'drizzle-orm'
import { getDb, type Database } from '@/db/client'
import { episodeInterestMatches, episodes, insights, summaries, transcripts } from '@/db/schema'
import { AuthError } from '@/lib/auth/errors'
import type { Episode } from '@/db/schema'
import { feedTranscriptCandidatesFor, enqueueAcquireTranscript } from '@/lib/transcripts/enqueue-acquisition'
import { QUEUES } from '@/queue/queues'

/**
 * Backfill: re-run any pipeline step an episode never got, for one episode or a
 * whole feed.
 *
 * The plan is computed from persisted state and the plan function is pure — "what is
 * missing" is testable without a database, and the runner only ever enqueues into the
 * queues whose handlers already skip done work:
 *
 * - `ingest-episode` → `matchEpisodeForAllUsers` upserts decisions, never duplicates
 * - `acquire-transcript` → `already_present` hands off to summarization instead of
 *   re-transcribing (the expensive half)
 * - `summarize-episode` → per-user `already_present` / `onConflictDoNothing`
 * - `link-insights` → insights are keyed by (summaryId, ordinal), so a re-link only
 *   fills gaps
 *
 * Enqueuing into the real queue rather than calling handlers inline keeps one code
 * path: the worker's serialization, retry policy, and rate limits all still apply.
 */

export type BackfillStep = 'match' | 'transcript' | 'summary' | 'insights'

export interface EpisodePipelineSnapshot {
  hasMatches: boolean
  hasTranscript: boolean
  /** Matched users without their own summary row. */
  matchedUsersMissingSummary: number
  /** Summary ids with no insights rows — linking never ran (or produced nothing). */
  summariesMissingInsights: string[]
}

/**
 * Pure skip logic: which steps this episode still needs, in pipeline order.
 *
 * `summary` requires a transcript — enqueueing summarize without one would fail and
 * burn retries on a job that cannot possibly succeed. `insights` needs no transcript,
 * only a stored summary.
 */
export function planEpisodeBackfill(snapshot: EpisodePipelineSnapshot): BackfillStep[] {
  const steps: BackfillStep[] = []

  if (!snapshot.hasMatches) steps.push('match')
  if (!snapshot.hasTranscript) steps.push('transcript')
  if (snapshot.hasTranscript && snapshot.matchedUsersMissingSummary > 0) steps.push('summary')
  if (snapshot.summariesMissingInsights.length > 0) steps.push('insights')

  return steps
}

export interface BackfillEnqueuers {
  enqueueMatch: (episodeId: string) => Promise<void>
  enqueueAcquireTranscript: (episodeId: string, episode: Episode) => Promise<void>
  enqueueSummarize: (episodeId: string) => Promise<void>
  enqueueLinkInsights: (episodeId: string, summaryId: string) => Promise<void>
}

async function defaultEnqueuers(): Promise<BackfillEnqueuers> {
  // pg-boss is imported lazily (the codebase-wide rule): importing this module must
  // never open a queue connection by itself.
  const { getBoss } = await import('@/queue/boss')
  const boss = await getBoss()

  return {
    enqueueMatch: (episodeId) => boss.send(QUEUES.ingestEpisode, { episodeId }).then(() => undefined),
    enqueueAcquireTranscript: (episodeId, episode) =>
      enqueueAcquireTranscript(episodeId, feedTranscriptCandidatesFor(episode)),
    enqueueSummarize: (episodeId) =>
      boss.send(QUEUES.summarizeEpisode, { episodeId }).then(() => undefined),
    enqueueLinkInsights: (episodeId, summaryId) =>
      boss.send(QUEUES.linkInsights, { episodeId, summaryId }).then(() => undefined),
  }
}

export interface BackfillResult {
  episodeId: string
  steps: BackfillStep[]
}

/**
 * Backfills one episode: plans from persisted state, then enqueues each missing step.
 * An episode with nothing missing comes back with an empty plan and no side effects.
 */
export async function backfillEpisode(
  episodeId: string,
  options: { db?: Database; enqueuers?: BackfillEnqueuers } = {},
): Promise<BackfillResult> {
  const db = options.db ?? getDb()
  const enqueuers = options.enqueuers ?? (await defaultEnqueuers())

  const [episode] = await db.select().from(episodes).where(eq(episodes.id, episodeId)).limit(1)
  if (!episode) throw new AuthError('not_found', 'Episode not found')

  const [transcriptRow] = await db
    .select({ id: transcripts.id })
    .from(transcripts)
    .where(eq(transcripts.episodeId, episodeId))
    .limit(1)

  const matchRows = await db
    .select({ userId: episodeInterestMatches.userId })
    .from(episodeInterestMatches)
    .where(eq(episodeInterestMatches.episodeId, episodeId))

  const summaryRows = await db
    .select({ id: summaries.id, userId: summaries.userId })
    .from(summaries)
    .where(eq(summaries.episodeId, episodeId))

  const insightRows = await db
    .select({ summaryId: insights.summaryId })
    .from(insights)
    .where(eq(insights.episodeId, episodeId))

  const summarizedUserIds = new Set(summaryRows.map((row) => row.userId))
  const linkedSummaryIds = new Set(insightRows.map((row) => row.summaryId))

  const snapshot: EpisodePipelineSnapshot = {
    hasMatches: matchRows.length > 0,
    hasTranscript: transcriptRow !== undefined,
    matchedUsersMissingSummary: matchRows.filter((row) => !summarizedUserIds.has(row.userId)).length,
    summariesMissingInsights: summaryRows
      .filter((row) => !linkedSummaryIds.has(row.id))
      .map((row) => row.id),
  }

  const steps = planEpisodeBackfill(snapshot)
  if (steps.length === 0) return { episodeId, steps }

  // A failed episode is being given another run: move it back to `discovered` and
  // clear the reason, mirroring `retryFailedEpisode`, so the UI never shows `failed`
  // for work that is queued again.
  if (episode.status === 'failed') {
    await db
      .update(episodes)
      .set({ status: 'discovered', failureReason: null, updatedAt: new Date() })
      .where(eq(episodes.id, episodeId))
  }

  for (const step of steps) {
    switch (step) {
      case 'match':
        await enqueuers.enqueueMatch(episodeId)
        break
      case 'transcript':
        await enqueuers.enqueueAcquireTranscript(episodeId, episode)
        break
      case 'summary':
        await enqueuers.enqueueSummarize(episodeId)
        break
      case 'insights':
        for (const summaryId of snapshot.summariesMissingInsights) {
          await enqueuers.enqueueLinkInsights(episodeId, summaryId)
        }
        break
    }
  }

  return { episodeId, steps }
}

/**
 * Backfills every episode of one feed. Sequential on purpose: each episode's plan is
 * independent, but a feed import backfill should enqueue in a predictable order.
 */
export async function backfillFeed(
  feedId: string,
  options: { db?: Database; enqueuers?: BackfillEnqueuers } = {},
): Promise<BackfillResult[]> {
  const db = options.db ?? getDb()

  const episodeRows = await db
    .select({ id: episodes.id })
    .from(episodes)
    .where(eq(episodes.podcastId, feedId))

  const results: BackfillResult[] = []
  for (const row of episodeRows) {
    results.push(await backfillEpisode(row.id, options))
  }
  return results
}
