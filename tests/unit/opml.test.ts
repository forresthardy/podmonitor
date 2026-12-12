import { describe, expect, it } from 'vitest'
import { MAX_IMPORT_FEEDS, OpmlParseError, isFeedUrl, parseOpml } from '@/lib/feeds/opml'

const opml = (body: string): string =>
  `<?xml version="1.0" encoding="UTF-8"?><opml version="2.0"><head><title>Subscriptions</title></head><body>${body}</body></opml>`

describe('parseOpml', () => {
  it('extracts flat outlines with text and xmlUrl', () => {
    const result = parseOpml(
      opml(
        '<outline text="Acquired" xmlUrl="https://feeds.transistor.fm/acquired"/>' +
          '<outline text="Huberman Lab" xmlUrl="https://feeds.megaphone.fm/hubermanlab"/>',
      ),
    )

    expect(result.shows).toEqual([
      { feedUrl: 'https://feeds.transistor.fm/acquired', title: 'Acquired' },
      { feedUrl: 'https://feeds.megaphone.fm/hubermanlab', title: 'Huberman Lab' },
    ])
    expect(result.invalidCount).toBe(0)
  })

  it('walks nested outlines inside folder outlines (Overcast-style grouping)', () => {
    const result = parseOpml(
      opml(
        '<outline text="Business">' +
          '<outline text="Acquired" xmlUrl="https://feeds.transistor.fm/acquired"/>' +
          '<outline text="Deep" type="folder">' +
          '<outline text="Invest Like the Best" xmlUrl="https://feeds.megaphone.fm/CLS2859450455"/>' +
          '</outline></outline>',
      ),
    )

    expect(result.shows.map((show) => show.title)).toEqual(['Acquired', 'Invest Like the Best'])
  })

  it('falls back to the title attribute when text is absent, then to the URL', () => {
    const result = parseOpml(
      opml(
        '<outline title="Title Only" xmlUrl="https://example.com/a.rss"/>' +
          '<outline xmlUrl="https://example.com/b.rss"/>',
      ),
    )

    expect(result.shows.map((show) => show.title)).toEqual(['Title Only', 'https://example.com/b.rss'])
  })

  it('skips broken entries without failing the import', () => {
    const result = parseOpml(
      opml(
        '<outline text="No url at all"/>' +
          '<outline text="Not http" xmlUrl="ftp://example.com/feed.rss"/>' +
          '<outline text="Acquired" xmlUrl="https://feeds.transistor.fm/acquired"/>',
      ),
    )

    expect(result.shows).toEqual([{ feedUrl: 'https://feeds.transistor.fm/acquired', title: 'Acquired' }])
    expect(result.invalidCount).toBe(2)
  })

  it('treats folder outlines without xmlUrl as structure, not invalid entries', () => {
    const result = parseOpml(
      opml(
        '<outline text="Business"><outline text="Acquired" xmlUrl="https://feeds.transistor.fm/acquired"/></outline>',
      ),
    )

    expect(result.shows).toHaveLength(1)
    expect(result.invalidCount).toBe(0)
  })

  it('collapses duplicate feed URLs to the first occurrence', () => {
    const result = parseOpml(
      opml(
        '<outline text="Acquired" xmlUrl="https://feeds.transistor.fm/acquired"/>' +
          '<outline text="Acquired again" xmlUrl="https://feeds.transistor.fm/acquired"/>',
      ),
    )

    expect(result.shows).toEqual([{ feedUrl: 'https://feeds.transistor.fm/acquired', title: 'Acquired' }])
  })

  it('rejects documents that are not OPML at all', () => {
    expect(() => parseOpml('<rss><channel><title>Acquired</title></channel></rss>')).toThrow(OpmlParseError)
    expect(() => parseOpml('<html><body>error</body></html>')).toThrow(OpmlParseError)
  })

  it('rejects malformed XML with a readable message', () => {
    expect(() => parseOpml('not xml at all <')).toThrow(OpmlParseError)
  })

  it('answers an empty result for a valid but empty subscription list', () => {
    const result = parseOpml(opml(''))
    expect(result.shows).toEqual([])
    expect(result.invalidCount).toBe(0)
  })

  it('caps nothing at parse time — the cap is enforced by the API, not the parser', () => {
    // The parser reports everything it finds; MAX_IMPORT_FEEDS gates the write path so a
    // preview can still tell the reader how far over the limit they are.
    const many = Array.from({ length: MAX_IMPORT_FEEDS + 1 }, (_, i) => `<outline text="S${i}" xmlUrl="https://example.com/${i}.rss"/>`).join('')
    expect(parseOpml(opml(many)).shows).toHaveLength(MAX_IMPORT_FEEDS + 1)
  })
})

describe('isFeedUrl', () => {
  it('accepts http(s) and rejects other schemes and garbage', () => {
    expect(isFeedUrl('https://feeds.transistor.fm/acquired')).toBe(true)
    expect(isFeedUrl('http://example.com/feed.rss')).toBe(true)
    expect(isFeedUrl('ftp://example.com/feed.rss')).toBe(false)
    expect(isFeedUrl('javascript:alert(1)')).toBe(false)
    expect(isFeedUrl('not a url')).toBe(false)
    expect(isFeedUrl('')).toBe(false)
  })
})
