import { sql } from 'drizzle-orm'
import type PgBoss from 'pg-boss'
import { getDb, type Database } from '@/db/client'
import { AuthError } from '@/lib/auth/errors'
import { isPipelineQueue } from './queue-names'
import type { QueueName } from '@/queue/queues'

/**
 * Recovery for jobs that exhausted their retries.
 *
 * pg-boss 10 has a native `retry` (verified against 10.1.5): it moves a `failed` job
 * back into the runnable states with its retry budget reset. The handlers are already
 * idempotent (`already_present` outcomes, `onConflictDoNothing` writes), so a re-run
 * costs at most the work that was missing — never a duplicate summary or insight.
 */

/**
 * Retries one failed job.
 *
 * The state check is not pedantry: retrying an `active` job would run it twice
 * concurrently, and retrying a `completed` job would duplicate its side effects.
 */
export async function retryFailedJob(
  boss: PgBoss,
  queue: string,
  jobId: string,
): Promise<{ jobId: string; queue: string }> {
  if (!isPipelineQueue(queue)) {
    throw new AuthError('invalid_input', `Unknown pipeline queue: ${queue}`)
  }

  const job = await boss.getJobById(queue, jobId)
  if (!job) throw new AuthError('not_found', 'Job not found')
  if (job.state !== 'failed') {
    throw new AuthError('invalid_input', `Only a failed job can be retried (state: ${job.state})`)
  }

  await boss.retry(queue, jobId)
  return { jobId, queue }
}

export interface BulkRetryResult {
  retried: number
  byQueue: Array<{ queue: QueueName; count: number }>
}

/**
 * Retries every failed job in one queue, or across all pipeline queues when no
 * queue is given. Grouping ids per queue lets pg-boss reset them in one call each.
 */
export async function retryAllFailedJobs(
  boss: PgBoss,
  options: { queue?: string; db?: Database } = {},
): Promise<BulkRetryResult> {
  const db = options.db ?? getDb()
  const queue = options.queue
  if (queue && !isPipelineQueue(queue)) {
    throw new AuthError('invalid_input', `Unknown pipeline queue: ${queue}`)
  }

  const result = await db.execute<{ name: QueueName; id: string }>(
    sql`select name, id
        from pgboss.job
        where state = 'failed'
          ${queue ? sql`and name = ${queue}` : sql``}`,
  )

  const idsByQueue = new Map<QueueName, string[]>()
  for (const row of result.rows) {
    const ids = idsByQueue.get(row.name) ?? []
    ids.push(row.id)
    idsByQueue.set(row.name, ids)
  }

  let retried = 0
  const byQueue: BulkRetryResult['byQueue'] = []
  for (const [name, ids] of idsByQueue) {
    await boss.retry(name, ids)
    retried += ids.length
    byQueue.push({ queue: name, count: ids.length })
  }

  return { retried, byQueue }
}
