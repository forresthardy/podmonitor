import Link from 'next/link'

/**
 * Navigation for the public pages. Podcap presents as a brand, never a person: a
 * wordmark, the one useful link, and the calls to action a stranger needs. Signed-in
 * visitors get a single "Open app" link instead of auth CTAs — the app's own pages keep
 * AppNav, which stays deliberately app-only.
 */
export function MarketingNav({ signedIn }: { signedIn: boolean }) {
  return (
    <nav className="marketing-nav row-between" aria-label="Podcap">
      <Link href="/" className="wordmark">
        Podcap
      </Link>
      <div className="row-tight">
        <Link href="/pricing">Pricing</Link>
        {signedIn ? (
          <Link href="/dashboard">Open app</Link>
        ) : (
          <>
            <Link href="/login">Sign in</Link>
            <Link href="/register">Create account</Link>
          </>
        )}
      </div>
    </nav>
  )
}
