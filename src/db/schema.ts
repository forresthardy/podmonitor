import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  real,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  vector,
} from 'drizzle-orm/pg-core'
import { sql } from 'drizzle-orm'

/** Dimension of the insight embeddings (matches the spec's `vector(1536)`). */
export const EMBEDDING_DIMENSIONS = 1536

export const episodeStatus = pgEnum('episode_status', [
  'discovered',
  'transcribing',
  'summarized',
  'failed',
])

export const transcriptSource = pgEnum('transcript_source', ['feed_tag', 'asr', 'episode_page'])

/** How often a subscriber wants their digest email. */
export const digestCadence = pgEnum('digest_cadence', ['weekly', 'daily'])

/** The plan a user is on. Text in the database — paid/free is the only distinction the app makes. */
export type UserPlan = 'free' | 'paid'

export const insightRelation = pgEnum('insight_relation', ['extends', 'contradicts', 'echoes'])

/**
 * Outcome of scoring one episode against one user's interests.
 * `auto_queued`/`confirmed` are treated identically downstream (both mean "summarize this");
 * `review` is the borderline band awaiting a human confirm/dismiss; `skipped` never surfaces.
 */
export const interestMatchDecision = pgEnum('interest_match_decision', [
  'auto_queued',
  'review',
  'confirmed',
  'dismissed',
  'skipped',
])

/** Which pass produced the stored decision — see `src/lib/interest-matching/scoring.ts`. */
export const interestMatchSignal = pgEnum('interest_match_signal', ['cheap', 'transcript'])

export interface TranscriptSegment {
  start: number
  end: number
  text: string
  speaker?: string
}

export interface SummaryInsight {
  text: string
  context: string
  timestampSec: number | null
}

export interface SummaryQuote {
  quote: string
  speaker: string
  timestampSec: number
}

export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** Stored lowercased and trimmed; see `normalizeEmail`. */
    email: text('email').notNull(),
    passwordHash: text('password_hash').notNull(),
    /**
     * Whether the weekly digest job includes this account. Defaults to true so existing
     * accounts keep the behaviour they had before the column existed, and stored per user
     * rather than inferred from activity: "stop emailing me" must be a decision the reader
     * makes, not a side effect of a quiet week.
     */
    weeklyDigestOptIn: boolean('weekly_digest_opt_in').notNull().default(true),
    /**
     * Whether the match-alert job may email this account when an episode clears their
     * auto-queue threshold. Defaults to false — unlike the digest, these arrive unscheduled
     * and an existing account never asked for them; turning them on is the reader's decision.
     */
    alertEmailsOptIn: boolean('alert_emails_opt_in').notNull().default(false),
    /** Digest email frequency. Weekly keeps the behaviour every existing account had. */
    digestCadence: digestCadence('digest_cadence').notNull().default('weekly'),
    /**
     * Billing state. Every user starts free; the columns fill through the billing
     * webhook's single write path (src/lib/billing/service.ts) and only while
     * BILLING_ENABLED is on. `current_period_end` is the subscription's, not a grant
     * of access by itself — the plan column is what the app reads.
     */
    plan: text('plan').$type<UserPlan>().notNull().default('free'),
    stripeCustomerId: text('stripe_customer_id'),
    stripeSubscriptionId: text('stripe_subscription_id'),
    currentPeriodEnd: timestamp('current_period_end', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex('users_email_unique').on(table.email)],
)

/**
 * Server-side sessions. Only the SHA-256 hash of the token is stored, so a database
 * leak does not hand out live sessions.
 */
export const sessions = pgTable(
  'sessions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('sessions_token_hash_unique').on(table.tokenHash),
    index('sessions_user_id_idx').on(table.userId),
  ],
)

export const interests = pgTable(
  'interests',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    text: text('text').notNull(),
    weight: real('weight').notNull().default(1),
    active: boolean('active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('interests_user_id_idx').on(table.userId)],
)

export const podcasts = pgTable(
  'podcasts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    feedUrl: text('feed_url').notNull(),
    title: text('title').notNull(),
    imageUrl: text('image_url'),
    lastPolledAt: timestamp('last_polled_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex('podcasts_feed_url_unique').on(table.feedUrl)],
)

export const episodes = pgTable(
  'episodes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    podcastId: uuid('podcast_id')
      .notNull()
      .references(() => podcasts.id, { onDelete: 'cascade' }),
    /** Feed-provided GUID: the idempotency key that stops re-ingestion. */
    guid: text('guid').notNull(),
    title: text('title').notNull(),
    publishedAt: timestamp('published_at', { withTimezone: true }),
    audioUrl: text('audio_url'),
    durationSec: integer('duration_sec'),
    description: text('description'),
    imageUrl: text('image_url'),
    /**
     * Raw `podcast:transcript` link from the feed, if the publisher provides one (e.g.
     * Transistor's recent Acquired episodes). Populated at ingestion time; the transcript
     * acquisition stage is what actually fetches it and sets `transcriptSource` to `feed_tag`.
     */
    transcriptUrl: text('transcript_url'),
    itunesEpisode: integer('itunes_episode'),
    itunesSeason: integer('itunes_season'),
    status: episodeStatus('status').notNull().default('discovered'),
    transcriptSource: transcriptSource('transcript_source'),
    failureReason: text('failure_reason'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('episodes_guid_unique').on(table.guid),
    index('episodes_podcast_id_idx').on(table.podcastId),
    index('episodes_status_idx').on(table.status),
  ],
)

/**
 * One row per (episode, user): the editorial decision layer sitting between the global
 * processing pipeline (`episodes.status`) and per-user summarization. Kept separate from
 * `episodes.status` because interest is per-user while episode processing is shared — two
 * users can reach opposite decisions on the same episode.
 */
export const episodeInterestMatches = pgTable(
  'episode_interest_matches',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    episodeId: uuid('episode_id')
      .notNull()
      .references(() => episodes.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** The interest that produced the winning score, if any (null when no interest matched at all). */
    interestId: uuid('interest_id').references(() => interests.id, { onDelete: 'set null' }),
    score: real('score').notNull(),
    signal: interestMatchSignal('signal').notNull(),
    decision: interestMatchDecision('decision').notNull(),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
    /**
     * Set when an alert email including this match has been sent. Null on everything
     * not yet sent, which is exactly the query the alert job runs (`decision =
     * 'auto_queued'` and null here): rate-limited matches simply stay null and ride
     * the next day's first alert instead of being dropped.
     */
    alertedAt: timestamp('alerted_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('episode_interest_matches_episode_user_unique').on(table.episodeId, table.userId),
    index('episode_interest_matches_user_decision_idx').on(table.userId, table.decision),
  ],
)

/**
 * One row per alert email actually sent: the ledger the daily rate limit counts against.
 * Written only on a real send (never in dry-run), mirroring how `digests` rows work.
 */
export const alertEmails = pgTable(
  'alert_emails',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    sentAt: timestamp('sent_at', { withTimezone: true }).notNull().defaultNow(),
    episodeIds: jsonb('episode_ids').$type<string[]>().notNull().default([]),
    matchCount: integer('match_count').notNull(),
  },
  (table) => [index('alert_emails_user_sent_at_idx').on(table.userId, table.sentAt)],
)

export const transcripts = pgTable(
  'transcripts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    episodeId: uuid('episode_id')
      .notNull()
      .references(() => episodes.id, { onDelete: 'cascade' }),
    fullText: text('full_text').notNull(),
    segments: jsonb('segments').$type<TranscriptSegment[]>().notNull().default([]),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex('transcripts_episode_id_unique').on(table.episodeId)],
)

export const summaries = pgTable(
  'summaries',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    episodeId: uuid('episode_id')
      .notNull()
      .references(() => episodes.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tldr: text('tldr').notNull(),
    insights: jsonb('insights').$type<SummaryInsight[]>().notNull().default([]),
    quotes: jsonb('quotes').$type<SummaryQuote[]>().notNull().default([]),
    topics: jsonb('topics').$type<string[]>().notNull().default([]),
    model: text('model').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('summaries_episode_user_unique').on(table.episodeId, table.userId),
    index('summaries_user_id_idx').on(table.userId),
  ],
)

export const insights = pgTable(
  'insights',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    episodeId: uuid('episode_id')
      .notNull()
      .references(() => episodes.id, { onDelete: 'cascade' }),
    summaryId: uuid('summary_id')
      .notNull()
      .references(() => summaries.id, { onDelete: 'cascade' }),
    /**
     * 1-based position within its summary. This is the "#N" the cross-reference callout
     * cites ("see insight #2 from ..."), so it has to be stable and stored, not derived
     * from a query's row order.
     */
    ordinal: integer('ordinal').notNull(),
    text: text('text').notNull(),
    context: text('context'),
    timestampSec: integer('timestamp_sec'),
    embedding: vector('embedding', { dimensions: EMBEDDING_DIMENSIONS }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('insights_user_id_idx').on(table.userId),
    index('insights_summary_id_idx').on(table.summaryId),
    // Makes re-delivery of the linking job a no-op insert rather than a duplicate insight.
    uniqueIndex('insights_summary_ordinal_unique').on(table.summaryId, table.ordinal),
    // Cosine-similarity search over each user's own insights drives cross-referencing.
    index('insights_embedding_hnsw_idx').using(
      'hnsw',
      table.embedding.op('vector_cosine_ops'),
    ),
  ],
)

export const insightLinks = pgTable(
  'insight_links',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    insightId: uuid('insight_id')
      .notNull()
      .references(() => insights.id, { onDelete: 'cascade' }),
    relatedInsightId: uuid('related_insight_id')
      .notNull()
      .references(() => insights.id, { onDelete: 'cascade' }),
    relation: insightRelation('relation').notNull(),
    score: real('score').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('insight_links_pair_unique').on(
      table.insightId,
      table.relatedInsightId,
      table.relation,
    ),
    index('insight_links_insight_id_idx').on(table.insightId),
  ],
)

export const digests = pgTable(
  'digests',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** Monday of the digest week. */
    weekOf: date('week_of').notNull(),
    sentAt: timestamp('sent_at', { withTimezone: true }),
    episodeIds: jsonb('episode_ids').$type<string[]>().notNull().default([]),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex('digests_user_week_unique').on(table.userId, table.weekOf)],
)

/**
 * First-party product events, the raw material of the strategy doc's metric gates
 * (`docs/strategy.md`): activation, second-week return, email engagement. Type-only by
 * design — no email content, search text, or summary text is ever stored.
 */
export const appEventName = pgEnum('app_event_name', [
  'account_created',
  'first_feed_added',
  'first_opml_import_completed',
  'first_summary_viewed',
  'first_kb_search',
  'digest_email_sent',
  'alert_email_sent',
])

export const appEvents = pgTable(
  'app_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: appEventName('name').notNull(),
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull().defaultNow(),
    metadata: jsonb('metadata').$type<Record<string, unknown>>(),
  },
  (table) => [
    index('app_events_user_name_idx').on(table.userId, table.name),
    index('app_events_name_occurred_at_idx').on(table.name, table.occurredAt),
    // `first_*` events must exist at most once per user; the recurring email events are
    // deliberately exempt (there is one per send). The partial index — not a pre-insert
    // check — is what makes a concurrent double-fire harmless.
    uniqueIndex('app_events_first_once_unique')
      .on(table.userId, table.name)
      .where(sql`name not in ('digest_email_sent', 'alert_email_sent')`),
  ],
)

/**
 * One row per billable pipeline call: every LLM completion, and every ASR transcription
 * (see the `transcribe` purpose). This is the ledger the strategy doc's "AI cost < 30% of
 * revenue" gate reads. Token counts come from the provider's own usage report; the cost
 * estimate comes from `src/lib/llm/pricing.ts` — the only file to edit when prices move.
 */
export const llmUsage = pgTable(
  'llm_usage',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /**
     * Null when one call serves many users (summarization fans a single completion out
     * to every target user) — attributing the full cost to one of them would be a lie.
     */
    userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
    /** Pipeline stage that made the call, e.g. `summarize`, `relation`, `transcribe`. */
    purpose: text('purpose').notNull(),
    provider: text('provider').notNull(),
    model: text('model').notNull(),
    promptTokens: integer('prompt_tokens').notNull().default(0),
    completionTokens: integer('completion_tokens').notNull().default(0),
    /**
     * Null when the pricing table has no entry for this provider/model: an absent
     * estimate must stay visibly absent, not masquerade as free.
     */
    estimatedCostUsd: real('estimated_cost_usd'),
    /** Wall-clock duration of the call. Null for transcription (measured nowhere yet). */
    latencyMs: integer('latency_ms'),
    /** Audio minutes transcribed; set only on `transcribe` rows. */
    audioMinutes: real('audio_minutes'),
    metadata: jsonb('metadata').$type<Record<string, unknown>>(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('llm_usage_created_at_idx').on(table.createdAt),
    index('llm_usage_user_id_idx').on(table.userId),
  ],
)

/** The pipeline states an episode can be in, as a TS union for exhaustive UI mapping. */
export type EpisodeStatus = (typeof episodeStatus.enumValues)[number]
export type TranscriptSourceName = (typeof transcriptSource.enumValues)[number]
export type AppEventName = (typeof appEventName.enumValues)[number]

export type User = typeof users.$inferSelect
export type Session = typeof sessions.$inferSelect
export type Interest = typeof interests.$inferSelect
export type EpisodeInterestMatch = typeof episodeInterestMatches.$inferSelect
export type Podcast = typeof podcasts.$inferSelect
export type Episode = typeof episodes.$inferSelect
export type Transcript = typeof transcripts.$inferSelect
export type Summary = typeof summaries.$inferSelect
export type Insight = typeof insights.$inferSelect
export type InsightLink = typeof insightLinks.$inferSelect
export type Digest = typeof digests.$inferSelect
export type AlertEmail = typeof alertEmails.$inferSelect
export type DigestCadence = (typeof digestCadence.enumValues)[number]
