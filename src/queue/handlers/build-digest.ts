import { and, eq } from 'drizzle-orm'
import type PgBoss from 'pg-boss'
import { z } from 'zod'
import { getDb, type Database } from '@/db/client'
import { digests, users, type DigestCadence } from '@/db/schema'
import { assembleDigest, type DigestContent } from '@/lib/digest/assemble'
import { renderDigestEmail, type DigestEmailContent } from '@/lib/digest/render'
import { loadDigestSourceRows, listSubscribedUsers } from '@/lib/digest/service'
import {
  digestWindowFor,
  formatDateOnly,
  isDigestDue,
  startOfIsoWeekUtc,
  startOfUtcDay,
} from '@/lib/digest/week'
import { appBaseUrl, digestDryRunDefault } from '@/lib/env'
import { createEmailProviderFromEnv } from '@/lib/email/provider'
import type { EmailProvider } from '@/lib/email/types'
import { recordAppEventQuietly } from '@/lib/telemetry/events'
import { QUEUES } from '../queues'

/**
 * The digest stage.
 *
 * One `digests` row per (user, period), guarded by the table's unique index — a
 * re-delivered job never double-sends. `weekOf` is the period's start date: the Monday
 * for the weekly cadence, the day itself for the daily one. Dry-run mode (either the
 * payload flag, used by tests, or `DIGEST_DRY_RUN`, used by QA/staging) renders the
 * exact email a real send would produce but skips both the provider call and the
 * `digests` insert, so previewing never blocks a later real send for the same period.
 *
 * The job is scheduled daily because the daily cadence needs it to be; weekly readers
 * are filtered out per user by `isDigestDue`, not by the cron expression.
 */
export const buildDigestPayloadSchema = z.object({
  /** Explicit target (e.g. a manual resend) or omitted to build every subscribed user's digest. */
  userId: z.string().uuid().optional(),
  /**
   * `YYYY-MM-DD` override for the period's start; omitted = the current period. Mainly
   * for tests/backfill. Explicit targets and overrides are never subject to the
   * due-date check — a deliberate run is not the scheduler.
   */
  weekOf: z.string().optional(),
  dryRun: z.boolean().optional(),
})

export type BuildDigestPayload = z.infer<typeof buildDigestPayloadSchema>

export type BuildDigestOutcome =
  | 'sent'
  | 'dry_run'
  | 'already_present'
  | 'no_new_summaries'
  | 'not_due'
  | 'user_missing'

export interface BuildDigestUserResult {
  outcome: BuildDigestOutcome
  userId: string
  /** The period's start date (`YYYY-MM-DD`): the Monday for weekly, the day for daily. */
  weekOf: string
  cadence: DigestCadence
  content?: DigestContent
  rendered?: DigestEmailContent
}

export interface BuildDigestContext {
  db?: Database
  provider?: EmailProvider
  appUrl?: string
  /** Injectable clock so cadence/due-date tests are deterministic; defaults to real time. */
  now?: Date
}

/** The period whose digest is building "now" for a given cadence. */
function currentPeriodStart(cadence: DigestCadence, now: Date): Date {
  return cadence === 'daily' ? startOfUtcDay(now) : startOfIsoWeekUtc(now)
}

async function buildDigestForUser(
  user: { id: string; digestCadence: DigestCadence },
  periodStart: Date,
  dryRun: boolean,
  context: Required<Pick<BuildDigestContext, 'db'>> & BuildDigestContext,
): Promise<BuildDigestUserResult> {
  const { db } = context
  const weekOfDate = formatDateOnly(periodStart)
  const base: Omit<BuildDigestUserResult, 'outcome'> = {
    userId: user.id,
    weekOf: weekOfDate,
    cadence: user.digestCadence,
  }

  const [account] = await db.select().from(users).where(eq(users.id, user.id)).limit(1)
  if (!account) {
    return { outcome: 'user_missing', ...base }
  }

  // A real send checks idempotency before doing any work; a dry run always renders, even
  // for a period that was already sent, since previewing is the whole point.
  if (!dryRun) {
    const [existing] = await db
      .select({ id: digests.id })
      .from(digests)
      .where(and(eq(digests.userId, user.id), eq(digests.weekOf, weekOfDate)))
      .limit(1)
    if (existing) {
      return { outcome: 'already_present', ...base }
    }
  }

  const rows = await loadDigestSourceRows(db, user.id, digestWindowFor(periodStart, user.digestCadence))
  if (rows.length === 0) {
    return { outcome: 'no_new_summaries', ...base }
  }

  const content = assembleDigest(user.id, weekOfDate, rows)
  const rendered = renderDigestEmail(content, { appUrl: context.appUrl ?? appBaseUrl() })

  if (dryRun) {
    return { outcome: 'dry_run', ...base, content, rendered }
  }

  const provider = context.provider ?? createEmailProviderFromEnv()
  await provider.send({
    to: account.email,
    subject: rendered.subject,
    html: rendered.html,
    text: rendered.text,
  })

  await db
    .insert(digests)
    .values({
      userId: user.id,
      weekOf: weekOfDate,
      sentAt: new Date(),
      episodeIds: content.episodes.map((episode) => episode.episodeId),
    })
    // A concurrent delivery may have inserted it first; the unique index is the arbiter.
    .onConflictDoNothing({ target: [digests.userId, digests.weekOf] })

  // Send ledger for the strategy doc's engagement metrics: type only, never content.
  await recordAppEventQuietly(db, { userId: user.id, name: 'digest_email_sent' })

  return { outcome: 'sent', ...base, content, rendered }
}

export interface HandleBuildDigestResult {
  results: BuildDigestUserResult[]
}

/** A user the run targets, or a stand-in for an explicit id that no longer exists. */
interface DigestTarget {
  id: string
  digestCadence: DigestCadence
  missing?: boolean
}

async function resolveDigestTargets(
  payload: BuildDigestPayload,
  db: Database,
): Promise<DigestTarget[]> {
  if (payload.userId) {
    const [user] = await db
      .select({ id: users.id, digestCadence: users.digestCadence })
      .from(users)
      .where(eq(users.id, payload.userId))
      .limit(1)
    if (user) return [user]
    return [{ id: payload.userId, digestCadence: 'weekly', missing: true }]
  }
  return listSubscribedUsers(db)
}

/**
 * @param context Injectable db/provider/appUrl/now so tests never need a running pg-boss
 * or a real email provider — mirrors `SummarizeEpisodeContext`.
 */
export async function handleBuildDigest(
  rawPayload: unknown,
  context: BuildDigestContext = {},
): Promise<HandleBuildDigestResult> {
  const payload = buildDigestPayloadSchema.parse(rawPayload ?? {})
  const db = context.db ?? getDb()
  const now = context.now ?? new Date()
  const dryRun = payload.dryRun ?? digestDryRunDefault()

  const targets = await resolveDigestTargets(payload, db)
  const results: BuildDigestUserResult[] = []

  for (const target of targets) {
    // An explicit target that no longer exists is reported, not silently dropped.
    if (target.missing) {
      results.push({
        outcome: 'user_missing',
        userId: target.id,
        weekOf: '',
        cadence: target.digestCadence,
      })
      continue
    }

    // Scheduled runs happen daily; the weekly cadence's "Mondays only" is decided here.
    // An explicit weekOf override is a backfill/resend, which never waits for a Monday.
    if (payload.weekOf === undefined && !isDigestDue(now, target.digestCadence)) {
      results.push({
        outcome: 'not_due',
        userId: target.id,
        weekOf: formatDateOnly(currentPeriodStart(target.digestCadence, now)),
        cadence: target.digestCadence,
      })
      continue
    }

    const periodStart =
      payload.weekOf !== undefined
        ? new Date(`${payload.weekOf}T00:00:00.000Z`)
        : currentPeriodStart(target.digestCadence, now)

    results.push(await buildDigestForUser(target, periodStart, dryRun, { ...context, db }))
  }

  return { results }
}

/** Registers the `build-digest` pg-boss worker. */
export async function registerBuildDigestWorker(boss: PgBoss): Promise<void> {
  await boss.work(QUEUES.buildDigest, async (jobs) => {
    for (const job of jobs) {
      const result = await handleBuildDigest(job.data)
      const sent = result.results.filter((row) => row.outcome === 'sent').length
      console.log(`[build-digest] job ${job.id}: ${sent}/${result.results.length} sent`)
    }
  })
}

/**
 * Schedules the digest. Daily at 13:00 UTC: after the poll/summarize pipeline has had
 * the morning to catch up, and daily is what the daily cadence needs. Whether a given
 * subscriber is due today is `isDigestDue`'s job.
 */
export async function scheduleBuildDigest(boss: PgBoss): Promise<void> {
  await boss.schedule(QUEUES.buildDigest, '0 13 * * *', {})
}
