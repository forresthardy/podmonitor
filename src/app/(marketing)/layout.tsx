import type { ReactNode } from 'react'

/**
 * Chrome for the public marketing pages: a full-width canvas rather than the app's
 * reading column. Session-aware navigation is added by the pages that need it; this
 * layout stays renderable without a database.
 */
export default function MarketingLayout({ children }: { children: ReactNode }) {
  return (
    <main className="marketing">{children}</main>
  )
}
