import { NextResponse } from 'next/server'
import { requireUser } from '@/lib/auth/current-user'
import { enqueuePollFeeds } from '@/lib/feeds/enqueue-poll'
import { importFeeds } from '@/lib/feeds/import-service'
import { errorResponse, readJsonBody } from '@/lib/http'

export const dynamic = 'force-dynamic'

/**
 * Bulk-subscribes confirmed feed URLs and kicks ingestion immediately.
 *
 * The enqueue is best-effort on purpose: the podcasts are already committed when it runs,
 * and the recurring poll would cover them within 30 minutes anyway, so a queue hiccup
 * downgrades to a slower first ingest — it must not turn a successful import into a 500.
 */
export async function POST(request: Request) {
  try {
    const user = await requireUser()
    const result = await importFeeds(await readJsonBody(request), { userId: user.id })

    try {
      if (result.imported.length > 0) {
        await enqueuePollFeeds()
      }
    } catch (cause) {
      console.error('[feeds/import] poll enqueue failed; recurring poll will cover it', cause)
    }

    return NextResponse.json(result, { status: 201 })
  } catch (error) {
    return errorResponse(error)
  }
}
