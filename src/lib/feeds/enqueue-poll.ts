import { QUEUES } from '@/queue/queues'

/**
 * Sends a one-off `poll-feeds` job so a fresh import is ingested now instead of waiting
 * for the next cron tick (up to 30 minutes away).
 *
 * Imported lazily, for the same reason `enqueueAcquireTranscript` is: importing this
 * module (the import routes, the connected components) must never open a pg-boss
 * connection by itself.
 */
export const enqueuePollFeeds = async (): Promise<void> => {
  const { getBoss } = await import('@/queue/boss')
  const boss = await getBoss()
  await boss.send(QUEUES.pollFeeds, {})
}
