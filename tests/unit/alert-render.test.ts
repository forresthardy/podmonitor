import { describe, expect, it } from 'vitest'
import { renderAlertEmail, type AlertContent } from '@/lib/alerts/render'

const APP_URL = 'https://app.example.com'

describe('renderAlertEmail', () => {
  it('renders one matched episode as a single-match email', () => {
    const content: AlertContent = {
      matches: [
        {
          episodeId: 'episode-1',
          episodeTitle: 'The Standard Oil Episode',
          podcastTitle: 'Acquired',
          score: 0.82,
        },
      ],
    }

    const rendered = renderAlertEmail(content, { appUrl: APP_URL })

    expect(rendered.subject).toBe('New episode matching your interests')
    expect(rendered.html).toContain('Acquired — The Standard Oil Episode')
    expect(rendered.html).toContain('Matched 82% against your interests.')
    expect(rendered.text).toContain(`Open the app: ${APP_URL}`)
  })

  it('batches several matches into one email and pluralises the subject', () => {
    const content: AlertContent = {
      matches: [
        {
          episodeId: 'episode-1',
          episodeTitle: 'The Standard Oil Episode',
          podcastTitle: 'Acquired',
          score: 0.82,
        },
        {
          episodeId: 'episode-2',
          episodeTitle: 'Pricing power in SaaS',
          podcastTitle: 'Invest Like the Best',
          score: 0.6,
        },
      ],
    }

    const rendered = renderAlertEmail(content, { appUrl: APP_URL })

    expect(rendered.subject).toBe('2 new episodes matching your interests')
    expect(rendered.html).toContain('The Standard Oil Episode')
    expect(rendered.html).toContain('Pricing power in SaaS')
    expect(rendered.text).toContain('Invest Like the Best — Pricing power in SaaS')
  })

  it('escapes feed-provided titles so they never become markup', () => {
    const rendered = renderAlertEmail(
      {
        matches: [
          {
            episodeId: 'episode-1',
            episodeTitle: '<script>alert("x")</script>',
            podcastTitle: "Bobbsey's </td> Feed",
            score: 0.9,
          },
        ],
      },
      { appUrl: APP_URL },
    )

    expect(rendered.html).not.toContain('<script>')
    expect(rendered.html).toContain('&lt;script&gt;')
    expect(rendered.html).toContain('&lt;/td&gt;')
  })
})
