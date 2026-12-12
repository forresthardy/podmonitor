import { sql } from 'drizzle-orm'
import { getDb, type Database } from '@/db/client'
import type { EpisodeStatus } from '@/db/schema'

/**
 * Job-health visibility for the operator surface.
 *
 * Everything here reads, never writes: pg-boss's own `pgboss.job` table is the source
 * of truth for queue state, and the domain tables are the source of truth for
 * per-episode progress. Queries are raw SQL against `pgboss.*` because drizzle has no
 * schema for that table — pg-boss owns it (see `PG_BOSS_SCHEMA` in `src/queue/boss.ts`).
 */

/** pg-boss job states, mirrored from the `pgboss.job_state` enum. */
export const JOB_STATES = [
  'created',
  'retry',
  'active',
  'completed',
  'cancelled',
  'failed',
] as const

export type JobState = (typeof JOB_STATES)[number]

export type StateCounts = Record<JobState, number>

export function emptyStateCounts(): StateCounts {
  return { created: 0, retry: 0, active: 0, completed: 0, cancelled: 0, failed: 0 }
}

export interface QueueStateRow {
  name: string
  states: StateCounts
  total: number
}

export interface FailedJobView {
  jobId: string
  queue: string
  /** The job payload — for pipeline queues this carries the `episodeId`. */
  data: unknown
  error: string | null
  retryCount: number
  createdAt: string | null
  failedAt: string | null
}

export type StuckReason =
  | 'discovery_stalled'
  | 'transcription_overdue'
  | 'summary_overdue'

export interface EpisodePipelineState {
  episodeId: string
  podcastTitle: string
  title: string
  /** The DB enum cast to text is still an episode status — typed as one. */
  status: EpisodeStatus
  failureReason: string | null
  hasTranscript: boolean
  summaryCount: number
  matchCount: number
  lastJobQueue: string | null
  lastJobState: JobState | null
  lastJobAt: string | null
  stuck: StuckReason | null
  updatedAt: string | null
}

export interface PipelineHealthReport {
  queues: QueueStateRow[]
  totals: StateCounts
  recentFailures: FailedJobView[]
  episodes: EpisodePipelineState[]
  stuckEpisodes: EpisodePipelineState[]
}

/**
 * Stuck thresholds, in minutes of no progress. The transcription threshold is
 * deliberately past the `acquire-transcript` queue's 4-hour expiry: an episode still
 * `transcribing` after that long is one whose job expired without being marked failed,
 * which is exactly the silent-stuck case an expiry cannot catch by itself.
 */
export const DEFAULT_STUCK_THRESHOLDS = {
  /** No matching progress an hour after discovery means the ingest job never ran. */
  discoveredMinutes: 60,
  transcriptionMinutes: 8 * 60,
  /** A stored transcript with no summary a day later is stuck, not just slow. */
  summaryMinutes: 24 * 60,
}

/**
 * A failed job's error details live in the `output` jsonb column. When a worker
 * throws, pg-boss writes `{ name, message, stack }` there (verified against
 * pg-boss 10.1.5); anything else is rendered readably or reported as null.
 */
export function errorFromJobOutput(output: unknown): string | null {
  if (output === null || output === undefined) return null
  if (typeof output === 'string') return output
  if (typeof output === 'object' && 'message' in output) {
    const message = (output as { message?: unknown }).message
    return typeof message === 'string' && message !== '' ? message : JSON.stringify(output)
  }
  return JSON.stringify(output)
}

/**
 * Classifies one episode as stuck, or null when it is progressing normally.
 *
 * Pure so the thresholds and rules are testable without a database: the caller hands
 * over a snapshot and a clock. Only statuses that mean "work should have happened"
 * are candidates — `summarized` episodes are done, `failed` episodes are already
 * visible as failures, so neither can silently stall.
 */
export function classifyStuck(
  input: {
    status: string
    hasTranscript: boolean
    /** Minutes since the episode last showed pipeline progress. */
    ageMinutes: number
  },
  thresholds: typeof DEFAULT_STUCK_THRESHOLDS = DEFAULT_STUCK_THRESHOLDS,
): StuckReason | null {
  const { status, hasTranscript, ageMinutes } = input

  if (status === 'discovered' && ageMinutes >= thresholds.discoveredMinutes) {
    return 'discovery_stalled'
  }
  if (status === 'transcribing' && !hasTranscript) {
    if (ageMinutes >= thresholds.transcriptionMinutes) return 'transcription_overdue'
    return null
  }
  if (status === 'transcribing' && hasTranscript) {
    if (ageMinutes >= thresholds.summaryMinutes) return 'summary_overdue'
    return null
  }
  return null
}

function toDateTime(value: unknown): Date | null {
  if (value instanceof Date) return value
  // drizzle's raw execute returns timestamptz as strings, not Date objects.
  if (typeof value === 'string') {
    const parsed = new Date(value)
    return Number.isNaN(parsed.getTime()) ? null : parsed
  }
  return null
}

function iso(value: unknown): string | null {
  return toDateTime(value)?.toISOString() ?? null
}

/** Counts of jobs by queue and state, over every queue pg-boss knows about. */
export async function getQueueStateCounts(
  db: Database = getDb(),
): Promise<{ queues: QueueStateRow[]; totals: StateCounts }> {
  const result = await db.execute<{ name: string; state: JobState; count: number }>(
    sql`select name, state::text as state, count(*)::int as count
        from pgboss.job
        group by name, state`,
  )

  const totals = emptyStateCounts()
  const byQueue = new Map<string, StateCounts>()
  for (const row of result.rows) {
    const counts = byQueue.get(row.name) ?? emptyStateCounts()
    counts[row.state] += row.count
    byQueue.set(row.name, counts)
    totals[row.state] += row.count
  }

  const queues = [...byQueue.entries()]
    .map(([name, states]) => ({
      name,
      states,
      total: JOB_STATES.reduce((sum, state) => sum + states[state], 0),
    }))
    .sort((a, b) => a.name.localeCompare(b.name))

  return { queues, totals }
}

/** The most recent jobs that exhausted their retries, newest first. */
export async function getRecentFailedJobs(
  db: Database = getDb(),
  limit = 20,
): Promise<FailedJobView[]> {
  const result = await db.execute<{
    id: string
    name: string
    data: unknown
    output: unknown
    retry_count: number
    created_on: Date | null
    completed_on: Date | null
  }>(
    sql`select id, name, data, output, retry_count, created_on, completed_on
        from pgboss.job
        where state = 'failed'
        order by completed_on desc nulls last, created_on desc
        limit ${limit}`,
  )

  return result.rows.map((row) => ({
    jobId: row.id,
    queue: row.name,
    data: row.data,
    error: errorFromJobOutput(row.output),
    retryCount: row.retry_count,
    createdAt: iso(row.created_on),
    // A failed job keeps `completed_on` null — its last real timestamp is the one below.
    failedAt: iso(row.completed_on) ?? iso(row.created_on),
  }))
}

/**
 * Per-episode pipeline state for the operator view, newest activity first.
 *
 * The last pg-boss job whose payload names the episode is joined on — that is what
 * turns "episode X is transcribing" into "episode X is transcribing and its last
 * summarize job failed", the natural unit an operator reasons about.
 */
export async function getEpisodePipelineStates(
  db: Database = getDb(),
  limit = 100,
): Promise<EpisodePipelineState[]> {
  const result = await db.execute<{
    id: string
    podcast_title: string
    title: string
    status: EpisodeStatus
    failure_reason: string | null
    has_transcript: boolean
    summary_count: number
    match_count: number
    last_job_queue: string | null
    last_job_state: JobState | null
    last_job_at: Date | null
    updated_at: Date | null
  }>(
    sql`select e.id,
               p.title as podcast_title,
               e.title,
               e.status::text as status,
               e.failure_reason,
               (t.id is not null) as has_transcript,
               (select count(*) from summaries s where s.episode_id = e.id)::int as summary_count,
               (select count(*) from episode_interest_matches m
                 where m.episode_id = e.id)::int as match_count,
               j.name as last_job_queue,
               j.state::text as last_job_state,
               j.completed_on as last_job_at,
               e.updated_at
        from episodes e
        join podcasts p on p.id = e.podcast_id
        left join transcripts t on t.episode_id = e.id
        left join lateral (
          select name, state, completed_on
          from pgboss.job
          where data->>'episodeId' = e.id::text
          order by created_on desc
          limit 1
        ) j on true
        order by e.updated_at desc nulls last, e.created_at desc
        limit ${limit}`,
  )

  const now = new Date()
  return result.rows.map((row) => {
    const lastProgress =
      toDateTime(row.updated_at) ?? toDateTime(row.last_job_at) ?? now
    const stuck = classifyStuck({
      status: row.status,
      hasTranscript: row.has_transcript,
      ageMinutes: Math.max(0, (now.getTime() - lastProgress.getTime()) / 60_000),
    })
    return {
      episodeId: row.id,
      podcastTitle: row.podcast_title,
      title: row.title,
      status: row.status,
      failureReason: row.status === 'failed' ? row.failure_reason : null,
      hasTranscript: row.has_transcript,
      summaryCount: row.summary_count,
      matchCount: row.match_count,
      lastJobQueue: row.last_job_queue,
      lastJobState: row.last_job_state,
      lastJobAt: iso(row.last_job_at),
      stuck,
      updatedAt: iso(row.updated_at),
    }
  })
}

/** The whole operator report in one call — what `/admin` and `npm run ops:health` show. */
export async function getPipelineHealth(db: Database = getDb()): Promise<PipelineHealthReport> {
  const [{ queues, totals }, recentFailures, episodes] = await Promise.all([
    getQueueStateCounts(db),
    getRecentFailedJobs(db),
    getEpisodePipelineStates(db),
  ])

  return {
    queues,
    totals,
    recentFailures,
    episodes,
    stuckEpisodes: episodes.filter((episode) => episode.stuck !== null),
  }
}
