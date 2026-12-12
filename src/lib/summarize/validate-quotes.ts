import type { TranscriptSegment } from '@/db/schema'
import type { SummaryQuote } from './schema'

/**
 * A quote is real evidence, not the model's paraphrase, only if its timestamp actually
 * falls inside a transcript segment's span. This is the one check zod cannot do — schema
 * validation confirms shape, this confirms grounding against the source transcript.
 *
 * Matching allows a small tolerance around each segment: whisper segments carry
 * sub-second gaps between them and model timestamps drift by a second or two, so a
 * strict `start <= t <= end` reject quotes for real speech (observed: a quote at
 * 314.1s against the segment 316.62–318.50 holding its text). Tolerance only forgives
 * near-misses; a hallucinated timestamp lands far from any speech and still fails.
 */

/** Seconds of drift/gap forgiven on each side of a segment's span. */
const GROUNDING_TOLERANCE_SEC = 2

export interface QuoteTimestampIssue {
  quote: string
  timestampSec: number
}

export function findUngroundedQuotes(
  quotes: readonly SummaryQuote[],
  segments: readonly TranscriptSegment[],
): QuoteTimestampIssue[] {
  return quotes
    .filter(
      (quote) =>
        !segments.some(
          (segment) =>
            quote.timestampSec >= segment.start - GROUNDING_TOLERANCE_SEC &&
            quote.timestampSec <= segment.end + GROUNDING_TOLERANCE_SEC,
        ),
    )
    .map((quote) => ({ quote: quote.quote, timestampSec: quote.timestampSec }))
}

export class QuoteTimestampError extends Error {
  readonly issues: QuoteTimestampIssue[]

  constructor(issues: QuoteTimestampIssue[]) {
    super(
      `${issues.length} quote(s) have a timestampSec that does not fall within any ` +
        `transcript segment: ${issues.map((issue) => `"${issue.quote}" @ ${issue.timestampSec}s`).join('; ')}`,
    )
    this.name = 'QuoteTimestampError'
    this.issues = issues
  }
}

export function assertQuotesAreGrounded(
  quotes: readonly SummaryQuote[],
  segments: readonly TranscriptSegment[],
): void {
  const issues = findUngroundedQuotes(quotes, segments)
  if (issues.length > 0) throw new QuoteTimestampError(issues)
}
