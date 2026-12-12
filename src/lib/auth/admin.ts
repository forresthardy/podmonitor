import { AuthError } from './errors'
import { requireUser } from './current-user'
import { adminEmails } from '@/lib/env'

/**
 * Gating for the operator surface (`/admin`, its API routes, and the ops CLIs).
 *
 * The allowlist lives in the `ADMIN_EMAILS` env var rather than the database: the
 * surface exists to fix a broken pipeline, so its permission source must not depend
 * on pipeline state. The check is deny-by-default — an unset list closes the surface.
 */
export function isAdminEmail(email: string): boolean {
  return adminEmails().includes(email.trim().toLowerCase())
}

/**
 * The single gate every admin route goes through. Signed-in non-operators get
 * `forbidden` — the same response a signed-out visitor gets from `requireUser` —
 * so the API reveals no difference between "no session" and "not on the list".
 */
export async function requireAdmin() {
  const user = await requireUser()
  if (!isAdminEmail(user.email)) {
    throw new AuthError('forbidden', 'Operator access required')
  }
  return user
}
