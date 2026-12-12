import { sql } from 'drizzle-orm'
import type { Database } from '@/db/client'

/**
 * The strategy doc's go/no-go metric gates (`docs/strategy.md`), computed from the
 * first-party `app_events` and `llm_usage` ledgers — no third-party analytics. Pure
 * aggregation: `now` is injectable so tests can pin cohort windows.
 *
 * Metric definitions:
 * - Activation: accounts whose first summary has been opened / all accounts. The
 *   strategy gate is >= 40%.
 * - Second-week return: accounts at least 14 days old that recorded any event in
 *   days 7-14 after signup / accounts that old. The strategy gate is 25-40%.
 * - Free-to-paid: not computed — there is no billing system yet, so the rate is
 *   reported as unmeasurable rather than faked as zero.
 * - AI cost: estimated USD spent across the trailing 30 days, total and per account,
 *   priced from `src/lib/llm/pricing.ts`. The gate is < 30% of revenue.
 */

export interface StrategyMetrics {
  /** Total accounts — the denominator of every rate. */
  signups: number
  /** Accounts that have opened at least one summary. */
  activatedUsers: number
  /** `activatedUsers / signups`; null before the first signup. */
  activationRate: number | null
  /** Accounts old enough to have passed through their second week. */
  week2Cohort: number
  /** Cohort accounts active in days 7-14 after signup. */
  week2Returned: number
  /** `week2Returned / week2Cohort`; null before the first full cohort. */
  week2RetentionRate: number | null
  /** Null by design: no billing system exists yet, so conversion is unmeasurable. */
  freeToPaidRate: null
  freeToPaidNote: string
  /** Estimated LLM + transcription spend over the trailing 30 days, USD. */
  aiCostLast30DaysUsd: number
  /** `aiCostLast30DaysUsd / signups`; null before the first signup. */
  aiCostPerUserLast30DaysUsd: number | null
  /** Calls whose provider/model had no pricing entry — spend hiding in these. */
  unpricedUsageCalls30d: number
}

interface SignupRow extends Record<string, unknown> {
  signups: number
  activated: number
}

interface Week2Row extends Record<string, unknown> {
  cohort: number
  returned: number
}

interface CostRow extends Record<string, unknown> {
  totalCost: string | number | null
  unpricedCalls: number
}

export async function computeStrategyMetrics(db: Database, now = new Date()): Promise<StrategyMetrics> {
  const [signupRow] = (
    await db.execute<SignupRow>(sql`
      select
        (select count(*)::int from users) as signups,
        (select count(distinct user_id)::int from app_events
          where name = 'first_summary_viewed') as activated
    `)
  ).rows

  const [week2Row] = (
    await db.execute<Week2Row>(sql`
      select
        count(*)::int as cohort,
        count(*) filter (where exists (
          select 1 from app_events e
          where e.user_id = u.id
            and e.occurred_at >= u.created_at + interval '7 days'
            and e.occurred_at < u.created_at + interval '14 days'
        ))::int as returned
      from users u
      where u.created_at < ${now.toISOString()}::timestamptz - interval '14 days'
    `)
  ).rows

  const [costRow] = (
    // Raw `db.execute` rows keep their SQL column names, so the aliases must match the
    // CostRow interface exactly — camelCase, quoted to survive identifier folding.
    await db.execute<CostRow>(sql`
      select
        sum(estimated_cost_usd)::text as "totalCost",
        count(*) filter (where estimated_cost_usd is null)::int as "unpricedCalls"
      from llm_usage
      where created_at >= ${now.toISOString()}::timestamptz - interval '30 days'
    `)
  ).rows

  const signups = signupRow?.signups ?? 0
  const activated = signupRow?.activated ?? 0
  const totalCost = costRow?.totalCost !== null && costRow?.totalCost !== undefined
    ? Number.parseFloat(String(costRow.totalCost))
    : 0

  return {
    signups,
    activatedUsers: activated,
    activationRate: signups > 0 ? activated / signups : null,
    week2Cohort: week2Row?.cohort ?? 0,
    week2Returned: week2Row?.returned ?? 0,
    week2RetentionRate:
      (week2Row?.cohort ?? 0) > 0 ? (week2Row?.returned ?? 0) / (week2Row?.cohort ?? 0) : null,
    freeToPaidRate: null,
    freeToPaidNote: 'unmeasurable: no billing system exists yet',
    aiCostLast30DaysUsd: totalCost,
    aiCostPerUserLast30DaysUsd: signups > 0 ? totalCost / signups : null,
    unpricedUsageCalls30d: costRow?.unpricedCalls ?? 0,
  }
}
