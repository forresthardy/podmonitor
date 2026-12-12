/**
 * @vitest-environment jsdom
 */
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { FeedImport } from '@/components/feed-import'
import '../helpers/dom'

const previewShow = { feedUrl: 'https://feeds.transistor.fm/acquired', title: 'Acquired', alreadySubscribed: false }
const duplicateShow = {
  feedUrl: 'https://feeds.megaphone.fm/hubermanlab',
  title: 'Huberman Lab',
  alreadySubscribed: true,
}

function mockFetch(responses: Record<string, { body: unknown; status?: number }>) {
  return vi.fn(async (url: string) => {
    const match = Object.entries(responses).find(([path]) => url.endsWith(path))
    if (!match) throw new Error(`Unexpected fetch: ${url}`)
    return new Response(JSON.stringify(match[1].body), { status: match[1].status ?? 200 })
  })
}

describe('FeedImport', () => {
  it('offers both entry paths: file upload and paste', () => {
    render(<FeedImport />)
    expect(screen.getByLabelText('Upload an OPML export')).toBeTruthy()
    expect(screen.getByLabelText('Or paste the OPML XML')).toBeTruthy()
  })

  it('previews the parsed shows and marks already-subscribed ones', async () => {
    vi.stubGlobal(
      'fetch',
      mockFetch({
        '/api/feeds/import/preview': { body: { shows: [previewShow, duplicateShow], invalidCount: 1 } },
      }),
    )

    render(<FeedImport />)
    fireEvent.change(screen.getByLabelText('Or paste the OPML XML'), {
      target: { value: '<opml version="2.0"><body></body></opml>' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Preview' }))

    await waitFor(() => expect(screen.getByText('Review your shows')).toBeTruthy())
    expect(screen.getByText(/1 unreadable entr/)).toBeTruthy()
    expect(screen.getByText('Already subscribed')).toBeTruthy()

    // New shows start checked, duplicates start unchecked and disabled.
    const newBox = screen.getByLabelText('Acquired') as HTMLInputElement
    const duplicateBox = screen.getByLabelText('Huberman Lab') as HTMLInputElement
    expect(newBox.checked).toBe(true)
    expect(duplicateBox.checked).toBe(false)
    expect(duplicateBox.disabled).toBe(true)
  })

  it('confirms the selection and shows the import summary', async () => {
    vi.stubGlobal(
      'fetch',
      mockFetch({
        '/api/feeds/import/preview': { body: { shows: [previewShow], invalidCount: 0 } },
        '/api/feeds/import': { body: { imported: [previewShow.feedUrl], skipped: [], invalid: [] }, status: 201 },
      }),
    )

    const onImported = vi.fn().mockResolvedValue(undefined)
    render(<FeedImport onImported={onImported} />)
    fireEvent.change(screen.getByLabelText('Or paste the OPML XML'), {
      target: { value: '<opml version="2.0"><body></body></opml>' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Preview' }))

    await waitFor(() => fireEvent.click(screen.getByRole('button', { name: /Subscribe to 1 show/ })))

    await waitFor(() => expect(screen.getByText(/Imported 1 show/)).toBeTruthy())
    expect(onImported).toHaveBeenCalledOnce()
  })

  it('rejects a non-OPML file inline, stating the constraint', async () => {
    render(<FeedImport />)
    const input = screen.getByLabelText('Upload an OPML export') as HTMLInputElement
    fireEvent.change(input, { target: { files: [new File(['x'], 'notes.pdf', { type: 'application/pdf' })] } })

    expect(await screen.findByText(/is not an OPML export/)).toBeTruthy()
  })

  it('surfaces a server rejection instead of failing silently', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(JSON.stringify({ error: { code: 'invalid_input', message: 'That does not look like an OPML subscription file.' } }), {
          status: 400,
        }),
      ),
    )

    render(<FeedImport />)
    fireEvent.change(screen.getByLabelText('Or paste the OPML XML'), {
      target: { value: '<html>not opml</html>' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Preview' }))

    expect(await screen.findByText(/does not look like an OPML/)).toBeTruthy()
  })
})
