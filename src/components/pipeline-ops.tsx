'use client'

import type { EpisodePipelineState, PipelineHealthReport } from '@/lib/ops/pipeline-health'
import { EpisodeStatusBadge } from './ui/episode-status-badge'
import { useAsyncAction } from './hooks/use-async-action'

/**
 * The operator surface's report and actions.
 *
 * Presentational: the report arrives as props (rendered by the server component from
 * the same lib the CLI reads) and every mutation arrives as a callback, so the failure
 * paths are testable by handing it fakes. The four UI states live here: empty sections
 * explain themselves, errors surface above the affected list, pending disables the one
 * button being acted on, and partial data (a report with some sections empty) renders
 * section by section.
 */

const STATE_ORDER = ['created', 'retry', 'active', 'completed', 'cancelled', 'failed'] as const

const STUCK_LABELS: Record<string, string> = {
  discovery_stalled: 'Discovered but nothing picked it up',
  transcription_overdue: 'Transcription has run far past its expiry',
  summary_overdue: 'Transcript stored, but no summary a day later',
}

export interface PipelineOpsProps {
  report: PipelineHealthReport
  onRetryJob: (queue: string, jobId: string) => Promise<void>
  onRetryAll: () => Promise<void>
  onBackfillEpisode: (episodeId: string) => Promise<void>
}

function QueueCounts({ report }: { report: PipelineHealthReport }) {
  if (report.queues.length === 0) {
    return (
      <p className="muted" data-testid="queues-empty">
        No jobs recorded yet — the worker has not run against this database.
      </p>
    )
  }

  return (
    <table data-testid="queue-counts">
      <thead>
        <tr>
          <th>Queue</th>
          {STATE_ORDER.map((state) => (
            <th key={state}>{state}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {report.queues.map((queue) => (
          <tr key={queue.name}>
            <td>{queue.name}</td>
            {STATE_ORDER.map((state) => (
              <td key={state}>{queue.states[state]}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function RecentFailures({ report, onRetryJob }: Pick<PipelineOpsProps, 'report' | 'onRetryJob'>) {
  const retryJob = useAsyncAction(onRetryJob, 'Retry failed — check the server logs')

  if (report.recentFailures.length === 0) {
    return <p className="muted">No failed jobs — nothing to recover.</p>
  }

  return (
    <>
      {retryJob.error ? <p className="error">{retryJob.error}</p> : null}
      <ul className="plain stack" data-testid="recent-failures">
        {report.recentFailures.map((failure) => {
          const retrying = retryJob.pendingKey === failure.jobId

          return (
            <li key={failure.jobId} className="card stack">
              <div className="row-between">
                <strong>{failure.queue}</strong>
                <span className="muted">
                  attempt {failure.retryCount + 1} · {failure.failedAt ?? 'unknown time'}
                </span>
              </div>
              <p className="failure-reason">{failure.error ?? 'No error detail recorded'}</p>
              <div>
                <button
                  type="button"
                  disabled={retrying}
                  onClick={() => retryJob.run(failure.jobId, failure.queue, failure.jobId)}
                >
                  {retrying ? 'Retrying...' : 'Retry job'}
                </button>
              </div>
            </li>
          )
        })}
      </ul>
    </>
  )
}

function EpisodeStates({
  report,
  onBackfillEpisode,
}: Pick<PipelineOpsProps, 'report' | 'onBackfillEpisode'>) {
  const backfill = useAsyncAction(onBackfillEpisode, 'Backfill failed — check the server logs')

  if (report.episodes.length === 0) {
    return <p className="muted">No episodes yet — import a feed to start the pipeline.</p>
  }

  return (
    <>
      {backfill.error ? <p className="error">{backfill.error}</p> : null}
      <ul className="plain stack" data-testid="episode-states">
        {report.episodes.map((episode) => (
          <EpisodeStateRow
            key={episode.episodeId}
            episode={episode}
            backfill={backfill}
          />
        ))}
      </ul>
    </>
  )
}

function EpisodeStateRow({
  episode,
  backfill,
}: {
  episode: EpisodePipelineState
  backfill: ReturnType<typeof useAsyncAction<[string]>>
}) {
  const backfilling = backfill.pendingKey === episode.episodeId
  const pipelineFacts = [
    episode.hasTranscript ? 'transcript stored' : 'no transcript',
    `${episode.summaryCount} summary(ies)`,
    `${episode.matchCount} match(es)`,
  ].join(' · ')

  return (
    <li className="card stack">
      <div className="row-between">
        <strong>{episode.title}</strong>
        <EpisodeStatusBadge status={episode.status} />
      </div>
      <p className="muted">
        {[episode.podcastTitle, pipelineFacts].join(' · ')}
      </p>
      {episode.lastJobQueue ? (
        <p className="muted">
          Last job: {episode.lastJobQueue} ({episode.lastJobState})
        </p>
      ) : null}
      {episode.status === 'failed' && episode.failureReason ? (
        <p className="error failure-reason">{episode.failureReason}</p>
      ) : null}
      {episode.stuck ? (
        <p className="error" data-testid="stuck-reason">
          Stuck: {STUCK_LABELS[episode.stuck] ?? episode.stuck}
        </p>
      ) : null}
      <div>
        <button
          type="button"
          disabled={backfilling}
          onClick={() => backfill.run(episode.episodeId, episode.episodeId)}
        >
          {backfilling ? 'Backfilling...' : 'Backfill missing steps'}
        </button>
      </div>
    </li>
  )
}

export function PipelineOps({ report, onRetryJob, onRetryAll, onBackfillEpisode }: PipelineOpsProps) {
  const retryAll = useAsyncAction(onRetryAll, 'Retry failed — check the server logs')

  return (
    <section className="stack">
      <h2>Queue state</h2>
      <QueueCounts report={report} />

      <h2>Recent failures</h2>
      <RecentFailures report={report} onRetryJob={onRetryJob} />

      <h2>Episodes</h2>
      <EpisodeStates report={report} onBackfillEpisode={onBackfillEpisode} />

      <div className="row-between">
        <button type="button" disabled={retryAll.pending} onClick={() => void retryAll.run('all')}>
          {retryAll.pending ? 'Retrying...' : 'Retry all failed jobs'}
        </button>
      </div>
      {retryAll.error ? <p className="error">{retryAll.error}</p> : null}
    </section>
  )
}
