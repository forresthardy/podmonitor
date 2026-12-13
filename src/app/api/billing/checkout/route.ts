import { NextResponse } from 'next/server'
import { requireUser } from '@/lib/auth/current-user'
import { createCheckoutSession } from '@/lib/billing/service'
import { billingEnabled } from '@/lib/env'
import { errorResponse } from '@/lib/http'

export const dynamic = 'force-dynamic'

/**
 * Starts hosted Stripe Checkout for the signed-in user. While BILLING_ENABLED is off
 * the route does not exist: a bare 404, indistinguishable from any other missing path,
 * before any auth or work happens — there is no billing surface to discover.
 */
export async function POST() {
  if (!billingEnabled()) return new NextResponse(null, { status: 404 })

  try {
    const user = await requireUser()
    const url = await createCheckoutSession(user.id)
    return NextResponse.json({ url })
  } catch (error) {
    return errorResponse(error)
  }
}
