'use client'

import { useState, type ChangeEvent, type FormEvent } from 'react'
import { MAX_IMPORT_FEEDS } from '@/lib/feeds/opml'
import { postJson } from '@/lib/http-client'
import type { ImportFeedsResult } from '@/lib/feeds/import-service'
import type { ImportPreview } from '@/app/api/feeds/import/preview/route'
import { useAsyncAction } from './hooks/use-async-action'

/**
 * "Import from your podcast app": upload an OPML export or paste its XML, preview what
 * was found, confirm. Used from onboarding (the wedge's first-run path) and settings.
 *
 * The server owns parsing and duplicate detection — the preview is what `/api/feeds/import/preview`
 * returns, never a client-side parse — so the confirm step can only ever submit shows the
 * server itself validated.
 */

type Phase =
  | { kind: 'choose' }
  | { kind: 'preview'; opml: string; preview: ImportPreview; selected: Set<string> }
  | { kind: 'done'; result: ImportFeedsResult }

export function FeedImport({ onImported }: { onImported?: () => Promise<void> }) {
  const [phase, setPhase] = useState<Phase>({ kind: 'choose' })
  const [draftXml, setDraftXml] = useState('')
  const [fileError, setFileError] = useState<string | null>(null)
  const preview = useAsyncAction(
    async (opml: string) => {
      const result = await postJson<ImportPreview>('/api/feeds/import/preview', { opml })
      // Duplicates stay visible but unchecked: confirming them would be a no-op anyway.
      const selected = new Set(result.shows.filter((show) => !show.alreadySubscribed).map((show) => show.feedUrl))
      setPhase({ kind: 'preview', opml, preview: result, selected })
    },
    'Could not read that file — paste the XML instead or try again',
  )
  const confirm = useAsyncAction(
    async (feedUrls: string[]) => {
      const result = await postJson<ImportFeedsResult>('/api/feeds/import', { feeds: feedUrls })
      setPhase({ kind: 'done', result })
      await onImported?.()
    },
    'Could not subscribe to those shows, please try again',
  )

  async function readFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    // Accept by content type or extension — players disagree on which they set.
    const looksLikeOpml =
      file.type === 'text/xml' || file.type === 'application/xml' || /\.opml$/i.test(file.name) || /\.xml$/i.test(file.name)
    if (!looksLikeOpml) {
      // Validation error, inline, stating the constraint — no browser alert.
      setFileError(`"${file.name}" is not an OPML export. Choose a .opml or .xml file.`)
      return
    }
    setFileError(null)
    await preview.run('file', await file.text())
  }

  function submitPaste(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const xml = draftXml.trim()
    if (xml.length === 0) return
    void preview.run('paste', xml)
  }

  function toggle(feedUrl: string) {
    setPhase((current) => {
      if (current.kind !== 'preview') return current
      const selected = new Set(current.selected)
      if (selected.has(feedUrl)) selected.delete(feedUrl)
      else selected.add(feedUrl)
      return { ...current, selected }
    })
  }

  if (phase.kind === 'done') {
    const { result } = phase
    return (
      <section className="card stack" aria-live="polite">
        <h2>Import complete</h2>
        <p>
          Imported {result.imported.length} {result.imported.length === 1 ? 'show' : 'shows'}, skipped{' '}
          {result.skipped.length} already subscribed
          {result.invalid.length > 0 ? `, ignored ${result.invalid.length} unusable ${result.invalid.length === 1 ? 'entry' : 'entries'}` : ''}.
        </p>
        <p className="muted">New episodes appear as the imported feeds are polled.</p>
        <button type="button" className="secondary" onClick={() => setPhase({ kind: 'choose' })}>
          Import more
        </button>
      </section>
    )
  }

  if (phase.kind === 'preview') {
    const { preview: result, selected } = phase
    const duplicateCount = result.shows.filter((show) => show.alreadySubscribed).length
    return (
      <section className="card stack">
        <h2>Review your shows</h2>
        <p className="muted">
          {result.shows.length} found · {result.shows.length - duplicateCount} new
          {duplicateCount > 0 ? ` · ${duplicateCount} already subscribed` : ''}
          {result.invalidCount > 0 ? ` · ${result.invalidCount} unreadable ${result.invalidCount === 1 ? 'entry' : 'entries'} skipped` : ''}
        </p>

        <ul className="plain stack">
          {result.shows.map((show) => (
            <li key={show.feedUrl} className="row-between">
              <label className="row-tight" htmlFor={`import-${show.feedUrl}`}>
                <input
                  id={`import-${show.feedUrl}`}
                  type="checkbox"
                  checked={selected.has(show.feedUrl)}
                  disabled={show.alreadySubscribed}
                  onChange={() => toggle(show.feedUrl)}
                />
                <span>{show.title}</span>
              </label>
              {show.alreadySubscribed ? <span className="badge badge-neutral">Already subscribed</span> : null}
            </li>
          ))}
        </ul>

        {confirm.error ? <p className="error">{confirm.error}</p> : null}
        <div className="row-tight">
          <button
            type="button"
            disabled={selected.size === 0 || confirm.pending}
            onClick={() => void confirm.run('confirm', [...selected])}
          >
            {confirm.pending ? 'Subscribing...' : `Subscribe to ${selected.size} ${selected.size === 1 ? 'show' : 'shows'}`}
          </button>
          <button type="button" className="secondary" disabled={confirm.pending} onClick={() => setPhase({ kind: 'choose' })}>
            Cancel
          </button>
        </div>
      </section>
    )
  }

  return (
    <section className="card stack">
      <h2>Import from your podcast app</h2>
      <p className="muted">
        Export your subscriptions from Overcast, Pocket Casts, Apple Podcasts or Snipd as OPML,
        then upload the file (or paste its XML). Up to {MAX_IMPORT_FEEDS} shows per import.
      </p>

      <div>
        <label htmlFor="import-file">Upload an OPML export</label>
        <input id="import-file" type="file" accept=".opml,.xml,text/xml,application/xml" onChange={readFile} />
      </div>

      <form className="stack" onSubmit={submitPaste}>
        <div>
          <label htmlFor="import-paste">Or paste the OPML XML</label>
          <textarea
            id="import-paste"
            rows={5}
            value={draftXml}
            placeholder='<opml version="2.0"><body><outline text="My shows">…</outline></body></opml>'
            onChange={(event) => setDraftXml(event.target.value)}
          />
        </div>
        <button type="submit" className="secondary" disabled={draftXml.trim().length === 0 || preview.pending}>
          {preview.pending ? 'Reading...' : 'Preview'}
        </button>
      </form>

      {fileError ? <p className="error">{fileError}</p> : null}
      {preview.error ? <p className="error">{preview.error}</p> : null}
    </section>
  )
}
