import { NextResponse } from 'next/server'
import { z } from 'zod'
import { requireAdmin } from '@/lib/auth/admin'
import { errorResponse, readJsonBody } from '@/lib/http'
import { retryAllFailedJobs, retryFailedJob } from '@/lib/ops/retry'
import { getBoss } from '@/queue/boss'

export const dynamic = 'force-dynamic'

const retryRequestSchema = z.object({
  /** pg-boss queue name, e.g. `summarize-episode`. Required for single-job retries. */
  queue: z.string().optional(),
  // Omitted → retry every failed job (scoped to `queue` when given, else all queues).
  jobId: z.string().uuid().optional(),
})

/** Re-runs one failed job, or every failed job in a queue, or all of them. */
export async function POST(request: Request) {
  try {
    await requireAdmin()
    const body = retryRequestSchema.parse(await readJsonBody(request))
    if (body.jobId && !body.queue) {
      return NextResponse.json(
        { error: { code: 'invalid_input', message: 'queue is required when jobId is given' } },
        { status: 400 },
      )
    }

    const boss = await getBoss()
    if (body.jobId && body.queue) {
      const result = await retryFailedJob(boss, body.queue, body.jobId)
      return NextResponse.json(result)
    }

    const result = await retryAllFailedJobs(boss, body.queue ? { queue: body.queue } : {})
    return NextResponse.json(result)
  } catch (error) {
    return errorResponse(error)
  }
}
