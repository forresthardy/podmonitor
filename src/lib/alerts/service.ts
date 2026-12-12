import { and, desc, eq, gte, inArray, isNull, sql } from 'drizzle-orm'
import { z } from 'zod'
import { getDb, type Database } from '@/db/client'
import {
  alertEmails,
  episodeInterestMatches,
  episodes,
  podcasts,
  users,
} from '@/db/schema'
import { appBaseUrl, digestDryRunDefault } from '@/lib/env'
import { createEmailProviderFromEnv } from '@/lib/email/provider'
import type { EmailProvider } from '@/lib/email/types'
import { recordAppEventQuietly } from '@/lib/telemetry/events'
import { renderAlertEmail, type AlertEmailContent } from './render'

/**
 * Match-alert emails.
 *
 * The interest-matching job enqueues a debounced `send-alert` job whenever an episode
 * clears a user's auto-queue threshold (see `enqueueAlertEmail`); this module is the
 * job side. It batches every still-unsent auto-queued match for that user into one
 * email, and refuses to exceed `MAX_ALERT_EMAILS_PER_DAY` per user — matches that fall
 * victim to the cap stay `alerted_at = null` and ride the next day's first alert
 * instead of being dropped.
 */

export const MAX_ALERT_EMAILS_PER_DAY = 3

const RATE_LIMIT_WINDOW_MS = 24 * 60 * 60 * 1000

export const sendAlertPayloadSchema = z.object({
  userId: z.string().uuid(),
})

export type SendAlertPayload = z.infer<typeof sendAlertPayloadSchema>

export type SendAlertOutcome = 'sent' | 'dry_run' | 'rate_limited' | 'no_matches' | 'user_missing'

export interface SendAlertResult {
  outcome: SendAlertOutcome
  userId: string
  matchCount?: number
  rendered?: AlertEmailContent
}

export interface SendAlertContext {
  db?: Database
  provider?: EmailProvider
  appUrl?: string
  /** Injectable clock for rate-limit tests; defaults to the real time. */
  now?: Date
}

export interface LoadAlertMatchesRow {
  matchId: string
  episodeId: string
  episodeTitle: string
  podcastTitle: string
  score: number
}

/** Still-unsent auto-queued matches for one user, strongest first. */
async function loadUnalertedMatches(
  db: Database,
  userId: string,
): Promise<LoadAlertMatchesRow[]> {
  return db
    .select({
      matchId: episodeInterestMatches.id,
      episodeId: episodes.id,
      episodeTitle: episodes.title,
      podcastTitle: podcasts.title,
      score: episodeInterestMatches.score,
    })
    .from(episodeInterestMatches)
    .innerJoin(episodes, eq(episodes.id, episodeInterestMatches.episodeId))
    .innerJoin(podcasts, eq(podcasts.id, episodes.podcastId))
    .where(
      and(
        eq(episodeInterestMatches.userId, userId),
        eq(episodeInterestMatches.decision, 'auto_queued'),
        isNull(episodeInterestMatches.alertedAt),
      ),
    )
    .orderBy(desc(episodeInterestMatches.score))
}

async function countAlertsInWindow(db: Database, userId: string, since: Date): Promise<number> {
  const [row] = await db
    .select({ sent: sql<number>`count(*)::int` })
    .from(alertEmails)
    .where(and(eq(alertEmails.userId, userId), gte(alertEmails.sentAt, since)))
  return row?.sent ?? 0
}

/**
 * @param context Injectable db/provider/appUrl/now so tests never need a running
 * pg-boss or a real email provider — mirrors `BuildDigestContext`.
 */
export async function handleSendAlert(
  rawPayload: unknown,
  context: SendAlertContext = {},
): Promise<SendAlertResult> {
  const payload = sendAlertPayloadSchema.parse(rawPayload)
  const db = context.db ?? getDb()
  const now = context.now ?? new Date()

  const [user] = await db.select().from(users).where(eq(users.id, payload.userId)).limit(1)
  if (!user) {
    return { outcome: 'user_missing', userId: payload.userId }
  }

  const matches = await loadUnalertedMatches(db, payload.userId)
  if (matches.length === 0) {
    return { outcome: 'no_matches', userId: payload.userId }
  }

  const sent = await countAlertsInWindow(
    db,
    payload.userId,
    new Date(now.getTime() - RATE_LIMIT_WINDOW_MS),
  )
  if (sent >= MAX_ALERT_EMAILS_PER_DAY) {
    return { outcome: 'rate_limited', userId: payload.userId, matchCount: matches.length }
  }

  const rendered = renderAlertEmail(
    {
      matches: matches.map((match) => ({
        episodeId: match.episodeId,
        episodeTitle: match.episodeTitle,
        podcastTitle: match.podcastTitle,
        score: match.score,
      })),
    },
    { appUrl: context.appUrl ?? appBaseUrl() },
  )

  const dryRun = digestDryRunDefault()
  if (dryRun) {
    return { outcome: 'dry_run', userId: payload.userId, matchCount: matches.length, rendered }
  }

  const provider = context.provider ?? createEmailProviderFromEnv()
  await provider.send({
    to: user.email,
    subject: rendered.subject,
    html: rendered.html,
    text: rendered.text,
  })

  await db.insert(alertEmails).values({
    userId: payload.userId,
    sentAt: now,
    episodeIds: matches.map((match) => match.episodeId),
    matchCount: matches.length,
  })

  // Send ledger for the strategy doc's engagement metrics: type only, never content.
  await recordAppEventQuietly(db, { userId: payload.userId, name: 'alert_email_sent' })

  await db
    .update(episodeInterestMatches)
    .set({ alertedAt: now, updatedAt: now })
    .where(
      inArray(
        episodeInterestMatches.id,
        matches.map((match) => match.matchId),
      ),
    )

  return { outcome: 'sent', userId: payload.userId, matchCount: matches.length, rendered }
}
