import { redirect } from 'next/navigation'
import { AppNav } from '@/components/app-nav'
import { BillingSection } from '@/components/connected/billing-section'
import { SettingsForm } from '@/components/connected/settings-form'
import { getCurrentUser } from '@/lib/auth/current-user'
import { billingEnabled } from '@/lib/env'
import { getSettingsView } from '@/lib/settings/service'

export const dynamic = 'force-dynamic'

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ billing?: string }>
}) {
  const user = await getCurrentUser()
  if (!user) redirect('/login')

  const settings = await getSettingsView(user.id)
  const { billing } = await searchParams

  return (
    <div className="stack">
      <AppNav email={user.email} />
      <SettingsForm
        initialSettings={settings}
        billingSlot={
          billingEnabled() ? <BillingSection plan={user.plan} cancelled={billing === 'cancelled'} /> : null
        }
      />
    </div>
  )
}
