import { NextResponse } from 'next/server'
import { z } from 'zod'
import { requireAdmin } from '@/lib/auth/admin'
import { errorResponse, readJsonBody } from '@/lib/http'
import { backfillEpisode, backfillFeed } from '@/lib/ops/backfill'

export const dynamic = 'force-dynamic'

const backfillRequestSchema = z
  .object({
    episodeId: z.string().uuid().optional(),
    feedId: z.string().uuid().optional(),
  })
  .refine((body) => body.episodeId !== undefined || body.feedId !== undefined, {
    message: 'Provide episodeId or feedId',
  })

/** Re-runs any pipeline step an episode (or every episode of a feed) never got. */
export async function POST(request: Request) {
  try {
    await requireAdmin()
    const body = backfillRequestSchema.parse(await readJsonBody(request))

    if (body.episodeId) {
      const result = await backfillEpisode(body.episodeId)
      return NextResponse.json(result)
    }

    const results = await backfillFeed(body.feedId as string)
    return NextResponse.json({ feedId: body.feedId, episodes: results })
  } catch (error) {
    return errorResponse(error)
  }
}
