import type { ReactNode } from 'react'
import { MarketingNav } from '@/components/marketing-nav'
import { getCurrentUser } from '@/lib/auth/current-user'

export const dynamic = 'force-dynamic'

/**
 * Chrome for the public marketing pages: a full-width canvas and a session-aware public
 * nav. The session check is what makes the nav swap CTAs for "Open app" — and what keeps
 * this group dynamic, so `next build` never touches Postgres.
 */
export default async function MarketingLayout({ children }: { children: ReactNode }) {
  const user = await getCurrentUser()

  return (
    <main className="marketing">
      <MarketingNav signedIn={user !== null} />
      {children}
    </main>
  )
}
