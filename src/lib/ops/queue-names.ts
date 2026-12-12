import { ALL_QUEUES, type QueueName } from '@/queue/queues'

/** Whether a queue name is one of the pipeline queues this app owns. */
export function isPipelineQueue(name: string): name is QueueName {
  return (ALL_QUEUES as string[]).includes(name)
}
