import { QUEUES } from '@/queue/queues'

/**
 * Matches landing within this window of a scheduled alert share its email instead of
 * each firing one. Enforced by pg-boss's debounced send keyed on the user id: every
 * new match inside the window pushes the pending alert job back, so a burst of
 * matches coalesces into one job — and one email — that fires 10 minutes after the
 * last match stopped arriving.
 */
export const ALERT_BATCH_WINDOW_SECONDS = 600

export interface EnqueueAlertEmail {
  (userId: string): Promise<void>
}

/**
 * Schedules the `send-alert` job for one user. Imported lazily as the match service's
 * default so importing that module never opens a pg-boss connection by itself — the
 * same reason `enqueueAcquireTranscript` does.
 */
export const enqueueAlertEmail: EnqueueAlertEmail = async (userId) => {
  const { getBoss } = await import('@/queue/boss')
  const boss = await getBoss()
  await boss.sendDebounced(QUEUES.sendAlert, { userId }, {}, ALERT_BATCH_WINDOW_SECONDS, userId)
}
