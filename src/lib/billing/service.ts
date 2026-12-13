import { eq } from 'drizzle-orm'
import type Stripe from 'stripe'
import { getDb, type Database } from '@/db/client'
import { users, type UserPlan } from '@/db/schema'
import { AuthError } from '@/lib/auth/errors'
import { appBaseUrl, stripePriceId, stripeSecretKey, stripeWebhookSecret } from '@/lib/env'

/**
 * Stripe subscription billing. Every function here may only run while BILLING_ENABLED
 * is on — the API routes check the flag before calling, and the Stripe SDK is imported
 * lazily inside each function, so a flag-off deploy never loads or constructs the
 * client at all.
 *
 * All plan writes go through `applySubscriptionState` — one update path, so a webhook
 * mapping bug is one bug, not four.
 */

/** The webhook's only 400: a body that does not verify against the configured secret. */
export class WebhookSignatureError extends Error {
  constructor(cause: unknown) {
    super('Webhook signature verification failed')
    this.name = 'WebhookSignatureError'
    this.cause = cause
  }
}

/** Starts hosted Stripe Checkout for one user and returns the session URL. */
export async function createCheckoutSession(
  userId: string,
  db: Database = getDb(),
): Promise<string> {
  const { default: Stripe } = await import('stripe')
  const stripe = new Stripe(stripeSecretKey())

  const [user] = await db
    .select({ email: users.email, stripeCustomerId: users.stripeCustomerId })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1)
  if (!user) throw new AuthError('not_found', 'No such account')

  // Returning customers attach to their existing customer; everyone else gets one
  // created by the checkout itself, keyed on email.
  const customer = user.stripeCustomerId
    ? { customer: user.stripeCustomerId }
    : { customer_email: user.email }

  const session = await stripe.checkout.sessions.create({
    mode: 'subscription',
    line_items: [{ price: stripePriceId(), quantity: 1 }],
    client_reference_id: userId,
    metadata: { userId },
    ...customer,
    success_url: `${appBaseUrl()}/settings?billing=success`,
    cancel_url: `${appBaseUrl()}/settings?billing=cancelled`,
  })

  if (!session.url) throw new Error('Stripe checkout session returned no URL')
  return session.url
}

/**
 * Verifies and applies one webhook event. The raw body must be the bytes Stripe signed
 * — the route reads it with `await req.text()`, never a parsed-and-re-serialized body.
 * A bad signature throws before any mapping, so it is a 400 and zero writes.
 */
export async function handleWebhookEvent(
  rawBody: string,
  signature: string,
  db: Database = getDb(),
): Promise<void> {
  const { default: Stripe } = await import('stripe')
  const stripe = new Stripe(stripeSecretKey())

  let event: Stripe.Event
  try {
    event = stripe.webhooks.constructEvent(rawBody, signature, stripeWebhookSecret())
  } catch (cause) {
    throw new WebhookSignatureError(cause)
  }

  switch (event.type) {
    case 'checkout.session.completed': {
      const session = event.data.object as Stripe.Checkout.Session
      const userId = session.metadata?.userId ?? session.client_reference_id
      if (!userId) throw new Error('checkout.session.completed carried no user reference')

      await applySubscriptionState(db, userId, {
        plan: 'paid',
        customerId: stringOrNull(session.customer),
        subscriptionId: stringOrNull(session.subscription),
      })
      return
    }

    case 'customer.subscription.updated': {
      const subscription = event.data.object as Stripe.Subscription
      const plan =
        subscription.status === 'active' || subscription.status === 'trialing'
          ? 'paid'
          : 'free'
      const userId = await resolveWebhookUserId(
        db,
        subscription.metadata?.userId,
        stringOrNull(subscription.customer),
      )

      await applySubscriptionState(db, userId, {
        plan,
        subscriptionId: subscription.id,
        currentPeriodEnd: periodEndFrom(subscription),
      })
      return
    }

    case 'customer.subscription.deleted': {
      const subscription = event.data.object as Stripe.Subscription
      const userId = await resolveWebhookUserId(
        db,
        subscription.metadata?.userId,
        stringOrNull(subscription.customer),
      )

      await applySubscriptionState(db, userId, {
        plan: 'free',
        subscriptionId: null,
        currentPeriodEnd: null,
      })
      return
    }

    default:
      // Stripe sends many event types; anything we do not map is acknowledged unread.
      return
  }
}

interface SubscriptionState {
  plan?: UserPlan
  customerId?: string | null
  subscriptionId?: string | null
  currentPeriodEnd?: Date | null
}

/** The one write path for plan state. Undefined fields are left untouched. */
async function applySubscriptionState(
  db: Database,
  userId: string,
  state: SubscriptionState,
): Promise<void> {
  const patch: Partial<typeof users.$inferInsert> = {}
  if (state.plan !== undefined) patch.plan = state.plan
  if (state.customerId !== undefined) patch.stripeCustomerId = state.customerId
  if (state.subscriptionId !== undefined) patch.stripeSubscriptionId = state.subscriptionId
  if (state.currentPeriodEnd !== undefined) patch.currentPeriodEnd = state.currentPeriodEnd
  if (Object.keys(patch).length === 0) return

  await db.update(users).set(patch).where(eq(users.id, userId))
}

/**
 * Webhook user resolution: `metadata.userId` first (we set it at checkout), the stored
 * `stripe_customer_id` as fallback, and an error — which Stripe retries — when neither
 * resolves.
 */
async function resolveWebhookUserId(
  db: Database,
  metadataUserId: string | undefined,
  customerId: string | null,
): Promise<string> {
  if (metadataUserId) return metadataUserId

  if (customerId) {
    const [row] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.stripeCustomerId, customerId))
      .limit(1)
    if (row) return row.id
  }

  throw new Error('Webhook event carried no resolvable user reference')
}

/** Stripe's object shapes moved `current_period_end` between the subscription and its items across API versions; read either. */
function periodEndFrom(subscription: Stripe.Subscription): Date | null {
  const direct = (
    subscription as unknown as { current_period_end?: number | null }
  ).current_period_end
  if (direct) return new Date(direct * 1000)

  const firstItem = (
    subscription as unknown as { items?: { data?: Array<{ current_period_end?: number | null }> } }
  ).items?.data?.[0]?.current_period_end
  return firstItem ? new Date(firstItem * 1000) : null
}

/**
 * Stripe's expandable fields arrive as an id string or a full object depending on
 * expansion, so resolve them at runtime instead of pinning one shape.
 */
function stringOrNull(value: unknown): string | null {
  if (typeof value === 'string') return value
  if (
    value &&
    typeof value === 'object' &&
    'id' in value &&
    typeof (value as { id: unknown }).id === 'string'
  ) {
    return (value as { id: string }).id
  }
  return null
}
