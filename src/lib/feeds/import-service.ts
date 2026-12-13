import { eq, inArray } from 'drizzle-orm'
import { z } from 'zod'
import { getDb, type Database } from '@/db/client'
import { podcasts, users } from '@/db/schema'
import { AuthError } from '@/lib/auth/errors'
import { planAllowsShowInsert, ShowLimitError } from '@/lib/billing/entitlements'
import { recordFirstAppEventQuietly } from '@/lib/telemetry/events'
import { MAX_IMPORT_FEEDS, isFeedUrl } from './opml'

/**
 * Bulk feed subscription — the write half of OPML import.
 *
 * "Subscribe" is deliberately the same thing it is everywhere else in v1: make sure the
 * podcast row exists (podcasts are a global catalogue keyed on `feed_url`; there is no
 * per-user join table — see `src/lib/onboarding/service.ts` for that decision). The
 * recurring `poll-feeds` worker picks up every row in the catalogue, so a newly inserted
 * podcast is ingested on the next poll tick without this module knowing about queues.
 */

const feedUrlSchema = z.string().trim().min(1).max(2048)

const importSchema = z.object({
  feeds: z.array(feedUrlSchema).min(1),
})

export interface ImportFeedsResult {
  /** Feeds that had no podcast row before this call — the genuinely new subscriptions. */
  imported: string[]
  /** Feed URLs already in the catalogue (subscribed before, or imported by someone else). */
  skipped: string[]
  /** Entries rejected before touching the database (non-http URLs, over the cap). */
  invalid: string[]
}

/** The error the API route maps to a 400. */
export class FeedImportError extends AuthError {
  constructor(message: string) {
    super('invalid_input', message)
    this.name = 'FeedImportError'
  }
}

/**
 * Bulk-subscribes feed URLs. Idempotent: re-importing the same list reports everything as
 * skipped rather than duplicating rows, which is what makes a double-click or a re-run of
 * the same export safe.
 *
 * `onConflictDoNothing` mirrors `ensureSeedPodcasts`: an existing row is never modified —
 * its title edits and poll history survive an import untouched.
 */
export interface ImportFeedsOptions {
  db?: Database
  /**
   * Who ran the import — needed to record the `first_opml_import_completed` and
   * `first_feed_added` onboarding events; the catalogue itself is global, so the
   * option stays optional for callers that only touch the catalogue.
   */
  userId?: string
}

export async function importFeeds(
  input: unknown,
  options: ImportFeedsOptions = {},
): Promise<ImportFeedsResult> {
  const db = options.db ?? getDb()
  const parsed = importSchema.safeParse(input)
  if (!parsed.success) {
    throw new FeedImportError('Provide a non-empty list of feed URLs')
  }

  const invalid: string[] = []
  const valid: string[] = []
  // Same de-dupe rule as onboarding interests: one submission, one subscription.
  const seen = new Set<string>()
  for (const feedUrl of parsed.data.feeds) {
    if (!isFeedUrl(feedUrl)) {
      invalid.push(feedUrl)
      continue
    }
    if (!seen.has(feedUrl)) {
      seen.add(feedUrl)
      valid.push(feedUrl)
    }
  }

  if (valid.length > MAX_IMPORT_FEEDS) {
    throw new FeedImportError(
      `That import names ${valid.length} shows. Import up to ${MAX_IMPORT_FEEDS} at a time — split the list and try again.`,
    )
  }

  if (valid.length === 0) {
    return { imported: [], skipped: [], invalid }
  }

  // The free plan's show limit. Only feeds this import would actually add count —
  // re-importing an existing list consumes nothing (see entitlements.ts for why the
  // limit lives on the import action in v1).
  if (options.userId) {
    const existing = await existingFeedUrls(valid, db)
    const newCount = valid.filter((feedUrl) => !existing.has(feedUrl)).length
    const [account] = await db
      .select({ plan: users.plan })
      .from(users)
      .where(eq(users.id, options.userId))
      .limit(1)
    if (account && !planAllowsShowInsert(account.plan, newCount)) {
      throw new ShowLimitError()
    }
  }

  const inserted = await db
    .insert(podcasts)
    .values(valid.map((feedUrl) => ({ feedUrl, title: feedUrl })))
    .onConflictDoNothing({ target: podcasts.feedUrl })
    .returning({ feedUrl: podcasts.feedUrl })

  const importedUrls = new Set(inserted.map((row) => row.feedUrl))
  // Anything not inserted already had a row: report it as skipped, not silently dropped.
  const skipped = valid.filter((feedUrl) => !importedUrls.has(feedUrl))

  if (options.userId) {
    // "Completed" counts a finished import even when every feed was already in the
    // catalogue — the onboarding step happened either way.
    await recordFirstAppEventQuietly(db, {
      userId: options.userId,
      name: 'first_opml_import_completed',
    })
    if (inserted.length > 0) {
      await recordFirstAppEventQuietly(db, {
        userId: options.userId,
        name: 'first_feed_added',
        metadata: { feedCount: inserted.length },
      })
    }
  }

  return { imported: inserted.map((row) => row.feedUrl), skipped, invalid }
}

/** Feed URLs already present in the catalogue — what the preview step marks as duplicates. */
export async function existingFeedUrls(feedUrls: string[], db: Database = getDb()): Promise<Set<string>> {
  if (feedUrls.length === 0) return new Set()
  const rows = await db
    .select({ feedUrl: podcasts.feedUrl })
    .from(podcasts)
    .where(inArray(podcasts.feedUrl, feedUrls))
  return new Set(rows.map((row) => row.feedUrl))
}
