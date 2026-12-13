import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getCurrentUser } from '@/lib/auth/current-user'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Podcap — keep up with podcasts by reading, not listening',
  description:
    'Import the shows you follow, set your interests, and get a digest of the episodes that match — each with a summary you can read in minutes. Free to start.',
  openGraph: {
    title: 'Podcap — keep up with podcasts by reading, not listening',
    description:
      'A digest of the podcast episodes that match your interests, with summaries. Free to start.',
    type: 'website',
  },
}

const STEPS = [
  {
    title: 'Import your shows',
    body: 'Bring your existing subscriptions with an OPML export from the podcast app you already use.',
  },
  {
    title: 'Set your interests',
    body: 'Name the topics you actually care about. They are weighted, and you can change them anytime.',
  },
  {
    title: 'Get a matching digest',
    body: 'New episodes are scored against your interests. The ones that clear your bar arrive by email, each with a summary.',
  },
] as const

const FEATURES = [
  {
    title: 'Episode summaries',
    body: 'Read the argument and the notable quotes in minutes, and decide from there whether the audio is worth your time.',
  },
  {
    title: 'Interest-matched digests',
    body: 'A daily or weekly email with only the episodes that clear your interest bar — you set the cadence.',
  },
  {
    title: 'Interest alerts',
    body: 'When a fresh episode strongly matches, you hear about it without waiting for the next digest.',
  },
  {
    title: 'Connected insights',
    body: 'When one episode extends or contradicts another, Podcap links them so the through-line survives.',
  },
] as const

/**
 * The public front door. A signed-in visitor keeps today's contract — every public route
 * lands them on the dashboard — so the marketing page is what strangers see only.
 */
export default async function LandingPage() {
  const user = await getCurrentUser()
  if (user) redirect('/dashboard')

  return (
    <div className="stack">
      <section className="stack">
        <h1>Keep up with the shows you should be hearing — by reading them.</h1>
        <p>
          Podcap is for people who follow more podcasts than they have hours for. Import your
          shows, tell it what you care about, and get a digest of the episodes that match — each
          one summarized, so you can read the argument instead of queueing the audio.
        </p>
        <p className="row-tight">
          <Link href="/login">Sign in</Link>
          <Link href="/register">Create account</Link>
        </p>
      </section>

      <section className="stack">
        <h2>How it works</h2>
        <ol className="plain stack">
          {STEPS.map((step, index) => (
            <li key={step.title} className="stack">
              <strong>
                {index + 1} · {step.title}
              </strong>
              <span className="muted">{step.body}</span>
            </li>
          ))}
        </ol>
      </section>

      <section className="stack">
        <h2>What you get</h2>
        <ul className="plain stack">
          {FEATURES.map((feature) => (
            <li key={feature.title} className="stack">
              <strong>{feature.title}</strong>
              <span className="muted">{feature.body}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="card stack">
        <h2>Free to start</h2>
        <p>
          The free plan includes up to 3 shows. When you outgrow it, the paid plan adds unlimited
          shows — nothing else is held back.
        </p>
        <p>
          <Link href="/pricing">See pricing</Link>
        </p>
      </section>
    </div>
  )
}
