import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'

/**
 * The settings page's billing section is flag-gated at the server: while
 * BILLING_ENABLED is off (the deploy default) the page renders no billing UI at all;
 * with the flag on, a plan card with an Upgrade button appears. Auth and the settings
 * view are mocked — the flag gate is the behaviour under test.
 */

const SETTINGS_VIEW = {
  email: 'reader@example.com',
  weeklyDigestOptIn: true,
  digestCadence: 'weekly',
  alertEmailsOptIn: false,
  interests: [],
  recentDigests: [],
} as const

vi.mock('@/lib/auth/current-user', () => ({
  getCurrentUser: () =>
    Promise.resolve({ id: 'u1', email: 'reader@example.com', plan: 'free' as const }),
}))
vi.mock('@/lib/settings/service', () => ({
  getSettingsView: () => Promise.resolve(SETTINGS_VIEW),
}))

const { default: SettingsPage } = await import('@/app/(app)/settings/page')

const savedFlag = process.env.BILLING_ENABLED

afterEach(() => {
  if (savedFlag === undefined) delete process.env.BILLING_ENABLED
  else process.env.BILLING_ENABLED = savedFlag
})

describe('settings billing section', () => {
  it('renders no billing UI at all while the flag is off', async () => {
    delete process.env.BILLING_ENABLED

    const markup = renderToStaticMarkup(await SettingsPage({ searchParams: Promise.resolve({}) }))
    expect(markup).not.toContain('Billing')
    expect(markup).not.toContain('Upgrade')
  })

  it('renders the plan card with an Upgrade button while the flag is on', async () => {
    process.env.BILLING_ENABLED = 'true'

    const markup = renderToStaticMarkup(await SettingsPage({ searchParams: Promise.resolve({}) }))
    expect(markup).toContain('Billing')
    expect(markup).toContain('Free plan')
    expect(markup).toContain('Upgrade')
  })

  it('tells the reader a cancelled checkout cost them nothing', async () => {
    process.env.BILLING_ENABLED = 'true'

    const markup = renderToStaticMarkup(
      await SettingsPage({ searchParams: Promise.resolve({ billing: 'cancelled' }) }),
    )
    expect(markup).toContain('you were not charged')
  })
})
