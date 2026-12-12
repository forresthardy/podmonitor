import { eq, sql } from 'drizzle-orm'
import { getDb } from '@/db/client'
import {
  episodeInterestMatches,
  episodes,
  insights,
  podcasts,
  summaries,
  transcripts,
  users,
} from '@/db/schema'

/**
 * Seeds for the operator-surface integration tests. One helper per row type, each
 * returning the inserted row so tests can chain them.
 */

export async function seedUser(email: string) {
  const [user] = await getDb().insert(users).values({ email, passwordHash: 'not-a-real-hash' }).returning()
  if (!user) throw new Error('failed to seed user')
  return user
}

export async function seedPodcast(title = 'Acquired') {
  const [podcast] = await getDb()
    .insert(podcasts)
    .values({ feedUrl: `https://feeds.example.com/${crypto.randomUUID()}.xml`, title })
    .returning()
  if (!podcast) throw new Error('failed to seed podcast')
  return podcast
}

export async function seedEpisode(
  podcastId: string,
  overrides: Partial<typeof episodes.$inferInsert> = {},
) {
  const [episode] = await getDb()
    .insert(episodes)
    .values({
      podcastId,
      guid: crypto.randomUUID(),
      title: 'The Standard Oil Episode',
      ...overrides,
    })
    .returning()
  if (!episode) throw new Error('failed to seed episode')
  return episode
}

export async function seedTranscript(episodeId: string) {
  const [transcript] = await getDb()
    .insert(transcripts)
    .values({
      episodeId,
      fullText: 'One. Two.',
      segments: [
        { start: 0, end: 5, text: 'One.' },
        { start: 5, end: 10, text: 'Two.' },
      ],
    })
    .returning()
  if (!transcript) throw new Error('failed to seed transcript')
  return transcript
}

export async function seedMatch(episodeId: string, userId: string) {
  const [match] = await getDb()
    .insert(episodeInterestMatches)
    .values({ episodeId, userId, score: 0.9, signal: 'cheap', decision: 'auto_queued' })
    .returning()
  if (!match) throw new Error('failed to seed match')
  return match
}

export async function seedSummary(episodeId: string, userId: string) {
  const [summary] = await getDb()
    .insert(summaries)
    .values({
      episodeId,
      userId,
      tldr: 'tldr',
      insights: [{ text: 'i', context: 'c', timestampSec: 1 }],
      quotes: [{ quote: 'q', speaker: 's', timestampSec: 1 }],
      topics: ['t'],
      model: 'stub:stub-model',
    })
    .returning()
  if (!summary) throw new Error('failed to seed summary')
  return summary
}

export async function seedInsight(
  episodeId: string,
  userId: string,
  summaryId: string,
  ordinal = 1,
) {
  const [insight] = await getDb()
    .insert(insights)
    .values({ episodeId, userId, summaryId, ordinal, text: 'An insight' })
    .returning()
  if (!insight) throw new Error('failed to seed insight')
  return insight
}

/** Backdates an episode's progress clock so stuck-detection thresholds trip. */
export async function backdateEpisode(episodeId: string, minutesAgo: number): Promise<void> {
  await getDb().execute(
    sql`update episodes set updated_at = now() - (${minutesAgo} * interval '1 minute')
        where id = ${episodeId}`,
  )
}

/** Wipes pg-boss job rows from other tests so count assertions are exact. */
export async function clearPipelineJobs(): Promise<void> {
  await getDb().execute(sql`delete from pgboss.job`)
}

export async function readEpisode(episodeId: string) {
  const [episode] = await getDb().select().from(episodes).where(eq(episodes.id, episodeId)).limit(1)
  if (!episode) throw new Error('episode not found')
  return episode
}
