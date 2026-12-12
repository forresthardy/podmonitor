import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Agent } from 'undici'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SidecarError, transcribeAudioFile } from '@/lib/transcripts/sidecar'

/**
 * Regression coverage for a real bug found during v1 QA: Node's global fetch has its own
 * headersTimeout/bodyTimeout (undici defaults, 5 min) that is completely independent of the
 * AbortSignal passed to fetch(). ASR of a full-length episode is one long synchronous request
 * with no bytes sent back until it finishes, so without a dispatcher sized to the caller's
 * configured timeout, every transcription over ~5 minutes fails -- deterministically, on every
 * retry -- with a generic "fetch failed" that gives no hint this is a timeout at all.
 */

let tempDir: string
let audioPath: string

beforeEach(async () => {
  tempDir = await mkdtemp(join(tmpdir(), 'sidecar-test-'))
  audioPath = join(tempDir, 'episode.mp3')
  await writeFile(audioPath, Buffer.from('fake-audio-bytes'))
})

afterEach(async () => {
  await rm(tempDir, { recursive: true, force: true })
  vi.unstubAllGlobals()
})

describe('transcribeAudioFile', () => {
  it('posts through a dispatcher sized to the caller-configured timeout, not undici defaults', async () => {
    const fetchMock = vi.fn(
      async (_url: RequestInfo | URL, _init?: RequestInit) =>
        new Response(
          JSON.stringify({
            model: 'small',
            compute_type: 'int8',
            language: 'en',
            language_probability: 0.98,
            duration_sec: 12,
            segments: [{ start: 0, end: 1, text: 'hi' }],
          }),
          { status: 200 },
        ),
    )
    vi.stubGlobal('fetch', fetchMock)

    await transcribeAudioFile(audioPath, {
      baseUrl: 'http://localhost:8081',
      timeoutMs: 45_000,
    })

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const init = fetchMock.mock.calls[0]?.[1] as { dispatcher?: unknown } | undefined
    expect(init?.dispatcher).toBeInstanceOf(Agent)
  })

  it('surfaces the real fetch failure cause instead of a bare "fetch failed"', async () => {
    const cause = new Error('Headers Timeout Error')
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('fetch failed', { cause })
      }),
    )

    await expect(
      transcribeAudioFile(audioPath, { baseUrl: 'http://localhost:8081', timeoutMs: 1000 }),
    ).rejects.toMatchObject({
      constructor: SidecarError,
      message: expect.stringContaining('Headers Timeout Error'),
    })
  })
})
