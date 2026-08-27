import { redirect } from 'next/navigation'
import { AppNav } from '@/components/app-nav'
import { InterestManager } from '@/components/interest-manager'
import { ReviewQueue } from '@/components/review-queue'
import { SignOutButton } from '@/components/sign-out-button'
import { getCurrentUser } from '@/lib/auth/current-user'
import { listReviewQueue } from '@/lib/interest-matching/match-service'
import { listInterests } from '@/lib/interests/service'
import { hasCompletedOnboarding } from '@/lib/onboarding/service'

export const dynamic = 'force-dynamic'

export default async function DashboardPage() {
  const user = await getCurrentUser()
  if (!user) redirect('/login')

  // This is where '/', '/login', and '/register' all land a signed-in reader. Without this
  // gate a first-time user saw an empty interest manager with no explanation and no way to
  // reach onboarding short of typing the URL by hand — the same trap `/episodes` already
  // avoids.
  if (!(await hasCompletedOnboarding(user.id))) redirect('/onboarding')

  // The user id comes from the session, never from the request: this is the isolation boundary.
  const [interests, reviewItems] = await Promise.all([
    listInterests(user.id),
    listReviewQueue(user.id),
  ])

  return (
    <div className="stack">
      <AppNav email={user.email} />
      <h1>Podcap</h1>
      <p className="muted">Signed in as {user.email}</p>
      <InterestManager interests={interests} />
      <ReviewQueue items={reviewItems} />
      <SignOutButton />
    </div>
  )
}
