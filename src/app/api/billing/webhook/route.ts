import { NextResponse } from 'next/server'
import { handleWebhookEvent, WebhookSignatureError } from '@/lib/billing/service'
import { billingEnabled } from '@/lib/env'
import { errorResponse } from '@/lib/http'

export const dynamic = 'force-dynamic'

/**
 * Stripe calls this; there is no session to check. Signature verification is the only
 * gate, so the raw body must be read before anything else — verifying a parsed and
 * re-serialized body would fail. A bad signature is a 400 and zero writes; a mapped
 * event is acknowledged with 200 so Stripe does not retry it.
 */
export async function POST(request: Request) {
  if (!billingEnabled()) return new NextResponse(null, { status: 404 })

  try {
    const rawBody = await request.text()
    const signature = request.headers.get('stripe-signature')
    if (!signature) return new NextResponse(null, { status: 400 })

    await handleWebhookEvent(rawBody, signature)
    return NextResponse.json({ received: true })
  } catch (error) {
    if (error instanceof WebhookSignatureError) {
      return new NextResponse(null, { status: 400 })
    }
    return errorResponse(error)
  }
}
