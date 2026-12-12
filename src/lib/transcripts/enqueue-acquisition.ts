import type { Episode } from '@/db/schema'
import { QUEUES } from '@/queue/queues'
import type { FeedTranscriptCandidate } from './types'

/**
 * Builds the acquire-transcript job's feed-transcript candidates from the one raw
 * `podcast:transcript` URL the feed parser stores per episode (`episodes.transcriptUrl`).
 * MIME type is left blank — `planTranscriptAcquisition` falls back to the URL extension,
 * exactly as it does for every other feed-supplied candidate with an unhelpful declared type.
 */
export function feedTranscriptCandidatesFor(
  episode: Pick<Episode, 'transcriptUrl'>,
): FeedTranscriptCandidate[] {
  return episode.transcriptUrl ? [{ url: episode.transcriptUrl, mimeType: '' }] : []
}

export interface EnqueueAcquireTranscript {
  (episodeId: string, feedTranscripts: FeedTranscriptCandidate[]): Promise<void>
}

/**
 * Sends an episode to the `acquire-transcript` queue — the TRANSCRIPT stage entry point.
 *
 * Imported lazily wherever this is used as a default so importing the calling module
 * (interest matching, the review queue) never opens a pg-boss connection by itself; the
 * same reason `acquire-transcript.ts` and `summarize-episode.ts` lazily import `getBoss`.
 */
export const enqueueAcquireTranscript: EnqueueAcquireTranscript = async (
  episodeId,
  feedTranscripts,
) => {
  const { getBoss } = await import('@/queue/boss')
  const boss = await getBoss()
  await boss.send(QUEUES.acquireTranscript, { episodeId, feedTranscripts })
}
