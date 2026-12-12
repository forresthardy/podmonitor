import { NextResponse } from 'next/server'
import { requireUser } from '@/lib/auth/current-user'
import { existingFeedUrls } from '@/lib/feeds/import-service'
import { MAX_IMPORT_FEEDS, OpmlParseError, parseOpml } from '@/lib/feeds/opml'
import { errorResponse, readJsonBody } from '@/lib/http'

export const dynamic = 'force-dynamic'

export interface ImportPreviewShow {
  feedUrl: string
  title: string
  /** Already in the catalogue — shown as a duplicate in the preview, unchecked by default. */
  alreadySubscribed: boolean
}

export interface ImportPreview {
  shows: ImportPreviewShow[]
  /** Outlines skipped for having no usable feed URL. */
  invalidCount: number
}

/**
 * Server-side parse + duplicate check for the preview step.
 *
 * The client parses too, for an instant preview before the network round-trip, but the
 * server re-runs the same pure parser and owns the duplicate flags: the catalogue lives
 * here, and a client that trusted its own stale view would mislabel duplicates.
 */
export async function POST(request: Request) {
  try {
    await requireUser()
    const body = await readJsonBody(request)
    const opml = typeof (body as { opml?: unknown }).opml === 'string' ? (body as { opml: string }).opml : ''

    let parsed
    try {
      parsed = parseOpml(opml)
    } catch (error) {
      if (error instanceof OpmlParseError) {
        return NextResponse.json({ error: { code: 'invalid_input', message: error.message } }, { status: 400 })
      }
      throw error
    }

    if (parsed.shows.length > MAX_IMPORT_FEEDS) {
      return NextResponse.json(
        {
          error: {
            code: 'invalid_input',
            message: `That file lists ${parsed.shows.length} shows. Import up to ${MAX_IMPORT_FEEDS} at a time — split the list and try again.`,
          },
        },
        { status: 400 },
      )
    }

    const existing = await existingFeedUrls(parsed.shows.map((show) => show.feedUrl))
    const preview: ImportPreview = {
      shows: parsed.shows.map((show) => ({
        ...show,
        alreadySubscribed: existing.has(show.feedUrl),
      })),
      invalidCount: parsed.invalidCount,
    }
    return NextResponse.json(preview)
  } catch (error) {
    return errorResponse(error)
  }
}
