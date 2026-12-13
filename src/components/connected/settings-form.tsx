'use client'

import { useState, type ReactNode } from 'react'
import { FeedImport } from '@/components/feed-import'
import { SettingsPanel } from '@/components/settings-panel'
import { deleteJson, getJson, patchJson, postJson } from '@/lib/http-client'
import type { SettingsView } from '@/lib/settings/types'

interface SettingsResponse {
  settings: SettingsView
}

/**
 * Settings holds its own copy of the view because three different writes change it and each
 * one must leave the panel showing what the server stored. `refresh()` re-reads rather than
 * merging a guess: the interest list is server-ordered, and an add that collided with an
 * existing interest changes nothing at all — a local append would have shown a phantom row.
 */
export function SettingsForm({
  initialSettings,
  billingSlot,
}: {
  initialSettings: SettingsView
  /** Rendered by the page only while BILLING_ENABLED is on; passed through untouched. */
  billingSlot?: ReactNode
}) {
  const [settings, setSettings] = useState(initialSettings)

  async function refresh(): Promise<void> {
    const response = await getJson<SettingsResponse>('/api/settings')
    setSettings(response.settings)
  }

  return (
    <SettingsPanel
      settings={settings}
      onAddInterest={async (text) => {
        await postJson('/api/interests', { text })
        await refresh()
      }}
      onRemoveInterest={async (interestId) => {
        await deleteJson(`/api/interests/${interestId}`)
        await refresh()
      }}
      onSetDigestOptIn={async (optIn) => {
        const response = await patchJson<SettingsResponse>('/api/settings', {
          weeklyDigestOptIn: optIn,
        })
        setSettings(response.settings)
      }}
      onSetAlertOptIn={async (optIn) => {
        const response = await patchJson<SettingsResponse>('/api/settings', {
          alertEmailsOptIn: optIn,
        })
        setSettings(response.settings)
      }}
      onSetDigestCadence={async (cadence) => {
        const response = await patchJson<SettingsResponse>('/api/settings', {
          digestCadence: cadence,
        })
        setSettings(response.settings)
      }}
      importSlot={<FeedImport />}
      billingSlot={billingSlot}
    />
  )
}
