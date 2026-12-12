import { escapeHtml } from '@/lib/email/escape'

export interface AlertMatchItem {
  episodeId: string
  episodeTitle: string
  podcastTitle: string
  /** Clamped to [0, 1] by the scorer; rendered as a plain percentage. */
  score: number
}

export interface AlertContent {
  matches: AlertMatchItem[]
}

export interface AlertEmailContent {
  subject: string
  html: string
  text: string
}

export interface RenderAlertOptions {
  /** Where the email's "open the app" link points, e.g. `https://podcap.example.com/dashboard`. */
  appUrl: string
}

function renderMatchSectionHtml(match: AlertMatchItem): string {
  return `
    <tr>
      <td style="padding:16px 0;border-top:1px solid #e5e5e5;">
        <h2 style="margin:0 0 8px;font-size:16px;">${escapeHtml(match.podcastTitle)} — ${escapeHtml(match.episodeTitle)}</h2>
        <p style="margin:0;color:#333;">Matched ${Math.round(match.score * 100)}% against your interests.</p>
      </td>
    </tr>`
}

function renderMatchSectionText(match: AlertMatchItem): string[] {
  return [
    `${match.podcastTitle} — ${match.episodeTitle}`,
    `Matched ${Math.round(match.score * 100)}% against your interests.`,
    '',
  ]
}

/**
 * Pure render of alert content into an email (subject/html/text) — no I/O, no
 * provider. Same contract as `renderDigestEmail`: dry-run calls this so QA sees
 * the exact email a real send would produce.
 */
export function renderAlertEmail(content: AlertContent, options: RenderAlertOptions): AlertEmailContent {
  const matchCount = content.matches.length
  const subject =
    matchCount === 1
      ? 'New episode matching your interests'
      : `${matchCount} new episodes matching your interests`

  const html = `<!doctype html>
<html>
  <body style="font-family:-apple-system,sans-serif;max-width:600px;margin:0 auto;color:#111;">
    <h1 style="font-size:20px;">Something matching your interests just dropped</h1>
    <table role="presentation" style="width:100%;border-collapse:collapse;">
      ${content.matches.map(renderMatchSectionHtml).join('')}
    </table>
    <p style="margin-top:24px;">
      <a href="${options.appUrl}">Open Podcap</a> to read the full summary once it is ready.
    </p>
  </body>
</html>`

  const text = [
    'Something matching your interests just dropped',
    '',
    ...content.matches.flatMap(renderMatchSectionText),
    `Open the app: ${options.appUrl}`,
  ].join('\n')

  return { subject, html, text }
}
