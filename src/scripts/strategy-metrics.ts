import { closeDb, getDb } from '@/db/client'
import { computeStrategyMetrics } from '@/lib/metrics/strategy'

/**
 * CLI read path for the strategy doc's metric gates. Run with `npm run metrics`
 * (needs `DATABASE_URL`). Prints the same numbers as a JSON blob and a human table;
 * exits 0 even when metrics look bad — the numbers are the product, not a failure.
 */

const pct = (rate: number | null): string =>
  rate === null ? 'n/a' : `${(rate * 100).toFixed(1)}%`

const usd = (value: number | null): string =>
  value === null ? 'n/a' : `$${value.toFixed(4)}`

async function main(): Promise<void> {
  const metrics = await computeStrategyMetrics(getDb())

  console.log(JSON.stringify(metrics, null, 2))

  console.log(`
Strategy-doc metric gates (docs/strategy.md)
--------------------------------------------
Activation (gate >= 40%):            ${pct(metrics.activationRate)}  (${metrics.activatedUsers}/${metrics.signups})
Second-week return (gate 25-40%):    ${pct(metrics.week2RetentionRate)}  (${metrics.week2Returned}/${metrics.week2Cohort})
Free-to-paid (gate 3-10%):           ${metrics.freeToPaidNote}
AI cost, trailing 30 days:           ${usd(metrics.aiCostLast30DaysUsd)} total, ${usd(metrics.aiCostPerUserLast30DaysUsd)}/user (gate < 30% of revenue)
Unpriced usage calls in window:      ${metrics.unpricedUsageCalls30d}`)
}

main()
  .catch((error) => {
    console.error('[metrics] aggregation failed', error)
    process.exitCode = 1
  })
  .finally(() => closeDb())
