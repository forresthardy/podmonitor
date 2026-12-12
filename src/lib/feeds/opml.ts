import { XMLParser } from 'fast-xml-parser'

/**
 * OPML subscription-list parsing — the import half of the wedge (docs/strategy.md §The
 * wedge: every major player exports the shows a listener follows as OPML).
 *
 * Pure on purpose: no IO, no db. The import preview route runs it server-side so there is
 * exactly one authority on what counts as a valid entry — a client copy would drift.
 */

/** One show extracted from an OPML outline. `title` falls back to the feed URL when the export supplies no name. */
export interface OpmlShow {
  feedUrl: string
  title: string
}

export interface OpmlParseResult {
  shows: OpmlShow[]
  /** Outlines that named no usable http(s) feed URL and were not folders — reported, never fatal. */
  invalidCount: number
}

/** Per-import ceiling: a professional's subscription list is tens of shows, not thousands. */
export const MAX_IMPORT_FEEDS = 500

/** Thrown when the document cannot be read as OPML at all (not XML, or no `<opml>` root). */
export class OpmlParseError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'OpmlParseError'
  }
}

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  trimValues: true,
})

/** True for the only schemes a podcast feed can have. */
export function isFeedUrl(value: string): boolean {
  try {
    const url = new URL(value)
    return url.protocol === 'http:' || url.protocol === 'https:'
  } catch {
    return false
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * fast-xml-parser collapses a single child to a bare object and leaves an absent one
 * undefined; normalizing here keeps the walk below free of "one vs. many" special cases
 * (the same reason the RSS parser forces `isArray` on `<item>`).
 */
function childOutlines(value: unknown): Record<string, unknown>[] {
  if (Array.isArray(value)) return value.filter(isRecord)
  return isRecord(value) ? [value] : []
}

function attr(outline: Record<string, unknown>, name: string): string | null {
  const value = outline[`@_${name}`]
  if (typeof value !== 'string' && typeof value !== 'number') return null
  const text = String(value).trim()
  return text === '' ? null : text
}

interface WalkState {
  shows: OpmlShow[]
  invalidCount: number
}

function collectOutlines(value: unknown, state: WalkState): void {
  for (const outline of childOutlines(value)) {
    const xmlUrl = attr(outline, 'xmlUrl')
    const children = outline.outline

    if (xmlUrl !== null && isFeedUrl(xmlUrl)) {
      state.shows.push({
        feedUrl: xmlUrl,
        // `text` is the display name in every exporter; `title` is the spec alternative.
        title: attr(outline, 'text') ?? attr(outline, 'title') ?? xmlUrl,
      })
    } else if (xmlUrl !== null || childOutlines(children).length === 0) {
      // A folder (children, no xmlUrl) is structure, not a broken entry. An outline with
      // an unusable xmlUrl, or with neither a url nor children, is one.
      state.invalidCount += 1
    }

    collectOutlines(children, state)
  }
}

/**
 * Extracts every show outline from an OPML subscription export, nested ones included
 * (Overcast groups by folder; Snipd nests under `<body><outline>` too).
 *
 * Lenient by design: an outline that names no usable feed URL is counted as invalid and
 * skipped — one broken entry never fails the import. Only a document that is not OPML at
 * all raises `OpmlParseError`. Duplicate feed URLs within one file collapse to the first
 * occurrence, mirroring how the players themselves treat a re-exported list.
 */
export function parseOpml(xml: string): OpmlParseResult {
  let document: unknown
  try {
    document = parser.parse(xml)
  } catch (cause) {
    throw new OpmlParseError(`Could not read that file as XML: ${(cause as Error).message}`)
  }

  // Anything without an <opml> root (an RSS feed, an HTML error page) is not an import.
  if (!isRecord(document) || !isRecord(document.opml)) {
    throw new OpmlParseError('That does not look like an OPML subscription file.')
  }

  const opml = document.opml as Record<string, unknown>
  const state: WalkState = { shows: [], invalidCount: 0 }
  collectOutlines(isRecord(opml.body) ? opml.body.outline : undefined, state)

  // First occurrence wins; a player that lists a show twice means one subscription.
  // Inserted in reverse so the earliest outline ends up owning the key.
  const unique = [...new Map(state.shows.reverse().map((show) => [show.feedUrl, show])).values()].reverse()

  return { shows: unique, invalidCount: state.invalidCount }
}
