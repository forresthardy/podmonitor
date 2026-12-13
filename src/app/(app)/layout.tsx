import type { ReactNode } from 'react'

/**
 * Chrome for the signed-in app: the narrow 44rem reading column every app page was
 * designed against. Navigation is rendered per page (AppNav), so this layout only owns
 * the column itself.
 */
export default function AppLayout({ children }: { children: ReactNode }) {
  return <main>{children}</main>
}
