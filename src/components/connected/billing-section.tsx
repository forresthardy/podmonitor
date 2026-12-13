'use client'

import { useState } from 'react'
import type { UserPlan } from '@/db/schema'
import { postJson } from '@/lib/http-client'

interface CheckoutResponse {
  url: string
}

/**
 * The plan card and Upgrade affordance, rendered only while BILLING_ENABLED is on —
 * the flag-off settings page renders nothing here at all. Upgrade hands the reader to
 * hosted Stripe Checkout; the plan they come back to is whatever the webhook recorded.
 */
export function BillingSection({
  plan,
  cancelled = false,
}: {
  plan: UserPlan
  /** The reader came back from Stripe without paying (`/settings?billing=cancelled`). */
  cancelled?: boolean
}) {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function upgrade(): Promise<void> {
    setPending(true)
    setError(null)
    try {
      const response = await postJson<CheckoutResponse>('/api/billing/checkout', {})
      window.location.assign(response.url)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not start checkout')
      setPending(false)
    }
  }

  return (
    <section className="card stack" aria-label="Billing">
      <h2>Billing</h2>
      {cancelled ? (
        <p className="muted">Checkout was cancelled — you were not charged, and can retry anytime.</p>
      ) : null}
      <p>
        {plan === 'paid'
          ? 'Paid plan — unlimited shows. Thank you for keeping the lights on.'
          : `Free plan — up to 3 shows.`}
      </p>
      {plan === 'free' ? (
        <button type="button" disabled={pending} onClick={() => void upgrade()}>
          {pending ? 'Opening checkout...' : 'Upgrade'}
        </button>
      ) : null}
      {error ? <p className="error">{error}</p> : null}
    </section>
  )
}
