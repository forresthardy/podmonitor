import 'dotenv/config'
import { closeDb, getDb } from '@/db/client'
import { getPipelineHealth } from '@/lib/ops/pipeline-health'

/**
 * CLI read path for pipeline health. Run with `npm run ops:health` (needs DATABASE_URL).
 * Shows the same report as the /admin page: queue state counts, recent failures, and
 * per-episode pipeline state with stuck detection. Read-only.
 */

async function main(): Promise<void> {
  const report = await getPipelineHealth(getDb())

  console.log(JSON.stringify(report, null, 2))

  console.log('\nPipeline health (also at /admin)')
  console.log('--------------------------------')
  if (report.queues.length === 0) {
    console.log('No jobs recorded — the worker has not run against this database.')
  } else {
    for (const queue of report.queues) {
      const states = Object.entries(queue.states)
        .map(([state, count]) => `${state}=${count}`)
        .join(' ')
      console.log(`${queue.name.padEnd(20)} ${states}`)
    }
  }

  console.log(`\nFailed jobs (recent): ${report.recentFailures.length}`)
  for (const failure of report.recentFailures.slice(0, 5)) {
    console.log(`  [${failure.queue}] ${failure.jobId} — ${failure.error ?? 'no error detail'}`)
  }

  console.log(`\nEpisodes: ${report.episodes.length} shown, ${report.stuckEpisodes.length} stuck`)
  for (const episode of report.stuckEpisodes.slice(0, 10)) {
    console.log(`  STUCK (${episode.stuck}): ${episode.title} — ${episode.episodeId}`)
  }
}

main()
  .catch((error) => {
    console.error('[ops:health] report failed', error)
    process.exitCode = 1
  })
  .finally(() => closeDb())
