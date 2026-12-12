import 'dotenv/config'
import { closeDb } from '@/db/client'
import { retryAllFailedJobs, retryFailedJob } from '@/lib/ops/retry'
import { stopBoss, getBoss } from '@/queue/boss'

/**
 * Retry failed jobs. Run with `npm run ops:retry` (all failed jobs),
 * `npm run ops:retry -- --queue=summarize-episode` (one queue), or
 * `npm run ops:retry -- --queue=<name> --job=<uuid>` (one job).
 *
 * Safe to run repeatedly: only `failed` jobs are touched, and handlers are idempotent.
 */

interface Args {
  queue?: string
  job?: string
}

function parseArgs(argv: string[]): Args {
  const args: Args = {}
  for (const arg of argv) {
    const match = /^--([a-z]+)=(.+)$/.exec(arg)
    if (!match) throw new Error(`Unrecognized argument: ${arg}`)
    const [, name, value] = match
    if (name !== 'queue' && name !== 'job') throw new Error(`Unknown option: --${name}`)
    args[name] = value
  }
  return args
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2))
  const boss = await getBoss()

  if (args.job) {
    if (!args.queue) throw new Error('--queue is required when --job is given')
    const result = await retryFailedJob(boss, args.queue, args.job)
    console.log(`Retried job ${result.jobId} in queue ${result.queue}`)
    return
  }

  const result = await retryAllFailedJobs(boss, args.queue ? { queue: args.queue } : {})
  console.log(`Retried ${result.retried} failed job(s)`)
  for (const entry of result.byQueue) {
    console.log(`  ${entry.queue}: ${entry.count}`)
  }
}

main()
  .catch((error) => {
    console.error('[ops:retry] failed', error)
    process.exitCode = 1
  })
  .finally(async () => {
    await stopBoss()
    await closeDb()
  })
