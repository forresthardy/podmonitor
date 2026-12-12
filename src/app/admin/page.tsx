import { notFound, redirect } from 'next/navigation'
import { AppNav } from '@/components/app-nav'
import { PipelineOpsPanel } from '@/components/connected/pipeline-ops-panel'
import { getCurrentUser } from '@/lib/auth/current-user'
import { isAdminEmail } from '@/lib/auth/admin'
import { getPipelineHealth } from '@/lib/ops/pipeline-health'

export const dynamic = 'force-dynamic'

/**
 * The operator surface.
 *
 * Non-operators get `notFound()` — the same response as a URL that does not exist —
 * rather than a 403 page that confirms the route exists. Signed-out visitors are
 * redirected to login, matching every other page.
 */
export default async function AdminPage() {
  const user = await getCurrentUser()
  if (!user) redirect('/login')
  if (!isAdminEmail(user.email)) notFound()

  const report = await getPipelineHealth()

  return (
    <div className="stack">
      <AppNav email={user.email} />
      <h1>Pipeline operations</h1>
      <p className="muted">
        Queue health, recent failures, and recovery. Retry re-runs the exact job; backfill
        re-runs only the pipeline steps an episode is missing.
      </p>
      <PipelineOpsPanel report={report} />
    </div>
  )
}
