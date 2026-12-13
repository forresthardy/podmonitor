import type { Metadata } from 'next'
import Link from 'next/link'

export const metadata: Metadata = {
  title: 'Pricing — Podcap',
  description:
    'Start free with up to 3 shows. Upgrade when you outgrow it. No engagement mechanics — the limitations are stated on the page.',
  openGraph: {
    title: 'Pricing — Podcap',
    description: 'Free to start with up to 3 shows; upgrade for unlimited shows.',
    type: 'website',
  },
}

/**
 * Public pricing in plain HTML: two tiers, the honest limitations in their own section.
 * Feature claims name only what the app does today, and no identity — founder or
 * customer — appears anywhere on the page.
 */
export default function PricingPage() {
  return (
    <div className="stack">
      <section className="stack">
        <h1>Pricing</h1>
        <p className="muted">
          Two tiers, no engagement mechanics: the free limit is real and the upgrade is one
          constant away from being something else.
        </p>
      </section>

      <section className="card stack">
        <h2>Free</h2>
        <p className="price">$0</p>
        <ul className="plain">
          <li>Up to 3 shows</li>
          <li>Interest-matched daily and weekly digests</li>
          <li>Episode summaries</li>
          <li>Interest alerts</li>
        </ul>
        <p>
          <Link href="/register">Create account</Link>
        </p>
      </section>

      <section className="card stack">
        <h2>Paid</h2>
        <p className="price">$15/mo</p>
        <ul className="plain">
          <li>Everything in Free</li>
          <li>Unlimited shows</li>
        </ul>
        <p className="muted">
          Early version: during launch, unlimited shows is the only difference. The tier exists
          so the free limit is real and billing is testable — nothing else is held back.
        </p>
      </section>

      <section className="stack">
        <h2>Limitations</h2>
        <ul className="plain stack">
          <li>Summaries are AI-generated and can be wrong or miss nuance.</li>
          <li>Matching quality depends on the interests you set — vague interests, vague matches.</li>
          <li>The product is pilot-stage and features may change.</li>
          <li>Billing runs in test mode until launch.</li>
          <li>Public episode-summary pages don’t exist yet.</li>
        </ul>
      </section>
    </div>
  )
}
