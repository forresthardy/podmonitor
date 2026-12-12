import type PgBoss from 'pg-boss'
import { handleSendAlert } from '@/lib/alerts/service'
import { QUEUES } from '../queues'

export interface SendAlertJobData {
  userId: string
}

/**
 * Registers the `send-alert` worker: the notification stage. Jobs are enqueued with a
 * 10-minute debounce keyed on the user (see `enqueueAlertEmail`), so one job carries a
 * batch of matches that arrived inside the window. Every job against the same user
 * sends only the matches still unsent, which makes duplicate or overlapping jobs
 * no-ops rather than double emails.
 */
export async function registerSendAlertWorker(boss: PgBoss): Promise<void> {
  await boss.work<SendAlertJobData>(QUEUES.sendAlert, async (jobs) => {
    for (const job of jobs) {
      const result = await handleSendAlert(job.data)
      console.log(
        `[send-alert] job ${job.id}: ${result.outcome}` +
          (result.matchCount !== undefined ? ` (${result.matchCount} matches)` : ''),
      )
    }
  })
}
