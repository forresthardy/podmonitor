import 'dotenv/config'
import { closeDb, getDb } from '@/db/client'
import { backfillEpisode, backfillFeed } from '@/lib/ops/backfill'
import { stopBoss } from '@/queue/boss'

/**
 * Backfill missing pipeline steps. Run with
 * `npm run ops:backfill -- --episode=<uuid>` or `npm run ops:backfill -- --feed=<uuid>`.
 *
 * Idempotent: plans each episode from persisted state and enqueues only what is
 * missing; a fully-processed episode produces no jobs.
 */

function parseArg(argv: string[], name: 'episode' | 'feed'): string | undefined {
  const prefix = `--${name}=`
  const match = argv.find((arg) => arg.startsWith(prefix))
  if (!match) return undefined
  const value = match.slice(prefix.length)
  if (value === '') throw new Error(`--${name} requires a uuid`)
  return value
}

async function main(): Promise<void> {
  const episodeId = parseArg(process.argv.slice(2), 'episode')
  const feedId = parseArg(process.argv.slice(2), 'feed')

  if (!episodeId && !feedId) {
    throw new Error('Provide --episode=<uuid> or --feed=<uuid>')
  }
  if (episodeId && feedId) {
    throw new Error('Provide only one of --episode or --feed')
  }

  const db = getDb()

  if (episodeId) {
    const result = await backfillEpisode(episodeId, { db })
    console.log(
      result.steps.length === 0
        ? `Episode ${episodeId}: nothing to backfill`
        : `Episode ${episodeId}: enqueued ${result.steps.join(', ')}`,
    )
    return
  }

  const results = await backfillFeed(feedId as string, { db })
  console.log(`Feed ${feedId}: ${results.length} episode(s)`)
  for (const result of results) {
    console.log(
      result.steps.length === 0
        ? `  ${result.episodeId}: nothing to backfill`
        : `  ${result.episodeId}: enqueued ${result.steps.join(', ')}`,
    )
  }
}

main()
  .catch((error) => {
    console.error('[ops:backfill] failed', error)
    process.exitCode = 1
  })
  .finally(async () => {
    await stopBoss()
    await closeDb()
  })
