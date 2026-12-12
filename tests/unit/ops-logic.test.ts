import { afterEach, describe, expect, it } from 'vitest'
import { isAdminEmail } from '@/lib/auth/admin'
import { planEpisodeBackfill } from '@/lib/ops/backfill'
import { isPipelineQueue } from '@/lib/ops/queue-names'
import { classifyStuck, DEFAULT_STUCK_THRESHOLDS, errorFromJobOutput } from '@/lib/ops/pipeline-health'

/**
 * The pure decision logic behind the operator surface: stuck classification, job
 * error extraction, backfill skip rules, and admin gating. Database-backed behaviour
 * is covered in the integration tests.
 */

describe('classifyStuck', () => {
  it('flags a discovered episode past the matching threshold', () => {
    expect(
      classifyStuck({
        status: 'discovered',
        hasTranscript: false,
        ageMinutes: DEFAULT_STUCK_THRESHOLDS.discoveredMinutes,
      }),
    ).toBe('discovery_stalled')
  })

  it('leaves a fresh discovered episode alone', () => {
    expect(
      classifyStuck({ status: 'discovered', hasTranscript: false, ageMinutes: 5 }),
    ).toBeNull()
  })

  it('flags a transcribing episode past the transcription threshold', () => {
    expect(
      classifyStuck({
        status: 'transcribing',
        hasTranscript: false,
        ageMinutes: DEFAULT_STUCK_THRESHOLDS.transcriptionMinutes,
      }),
    ).toBe('transcription_overdue')
  })

  it('flags a stored transcript waiting on summarization', () => {
    expect(
      classifyStuck({
        status: 'transcribing',
        hasTranscript: true,
        ageMinutes: DEFAULT_STUCK_THRESHOLDS.summaryMinutes,
      }),
    ).toBe('summary_overdue')
  })

  it('never flags finished or failed episodes — their state is already visible', () => {
    for (const status of ['summarized', 'failed']) {
      expect(
        classifyStuck({ status, hasTranscript: true, ageMinutes: Number.MAX_SAFE_INTEGER }),
      ).toBeNull()
    }
  })

  it('treats the threshold as overdue-from, not overdue-after', () => {
    const at = DEFAULT_STUCK_THRESHOLDS.discoveredMinutes
    expect(classifyStuck({ status: 'discovered', hasTranscript: false, ageMinutes: at - 1 })).toBeNull()
    expect(classifyStuck({ status: 'discovered', hasTranscript: false, ageMinutes: at })).toBe(
      'discovery_stalled',
    )
  })
})

describe('errorFromJobOutput', () => {
  it('reads the message from pg-boss failure output', () => {
    expect(errorFromJobOutput({ name: 'Error', message: 'audio fetch failed', stack: '...' })).toBe(
      'audio fetch failed',
    )
  })

  it('survives shapes that carry no message', () => {
    expect(errorFromJobOutput(null)).toBeNull()
    expect(errorFromJobOutput(undefined)).toBeNull()
    expect(errorFromJobOutput('plain string')).toBe('plain string')
    expect(errorFromJobOutput({ code: 42 })).toBe('{"code":42}')
  })
})

describe('planEpisodeBackfill', () => {
  const complete = {
    hasMatches: true,
    hasTranscript: true,
    matchedUsersMissingSummary: 0,
    summariesMissingInsights: [],
  }

  it('plans nothing for a fully-processed episode', () => {
    expect(planEpisodeBackfill(complete)).toEqual([])
  })

  it('plans matching and transcription for a bare episode', () => {
    expect(
      planEpisodeBackfill({
        hasMatches: false,
        hasTranscript: false,
        matchedUsersMissingSummary: 0,
        summariesMissingInsights: [],
      }),
    ).toEqual(['match', 'transcript'])
  })

  it('plans summarization only when a transcript exists', () => {
    // No transcript: summarize would fail on arrival — skip it and let the
    // acquire-transcript job hand off when the transcript lands.
    expect(
      planEpisodeBackfill({
        hasMatches: true,
        hasTranscript: false,
        matchedUsersMissingSummary: 2,
        summariesMissingInsights: [],
      }),
    ).toEqual(['transcript'])

    expect(
      planEpisodeBackfill({ ...complete, matchedUsersMissingSummary: 2 }),
    ).toEqual(['summary'])
  })

  it('plans linking for summaries without insights, even with every summary present', () => {
    expect(
      planEpisodeBackfill({ ...complete, summariesMissingInsights: ['summary-1', 'summary-2'] }),
    ).toEqual(['insights'])
  })
})

describe('isPipelineQueue', () => {
  it('accepts pipeline queue names and rejects everything else', () => {
    expect(isPipelineQueue('summarize-episode')).toBe(true)
    expect(isPipelineQueue('poll-feeds')).toBe(true)
    expect(isPipelineQueue('not-a-queue')).toBe(false)
  })
})

describe('isAdminEmail', () => {
  const original = process.env.ADMIN_EMAILS

  afterEach(() => {
    process.env.ADMIN_EMAILS = original
  })

  it('matches case-insensitively across the comma-separated list', () => {
    process.env.ADMIN_EMAILS = '  Ops@Example.com,other@example.com '
    expect(isAdminEmail('ops@example.com')).toBe(true)
    expect(isAdminEmail('other@example.com')).toBe(true)
    expect(isAdminEmail('someone@example.com')).toBe(false)
  })

  it('denies by default — an unset or empty list closes the surface', () => {
    delete process.env.ADMIN_EMAILS
    expect(isAdminEmail('ops@example.com')).toBe(false)
    process.env.ADMIN_EMAILS = ' , ,'
    expect(isAdminEmail('ops@example.com')).toBe(false)
  })
})
