import { eq } from 'drizzle-orm'
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import { getDb } from '@/db/client'
import { users } from '@/db/schema'
import { FakeCookieStore } from '../helpers/cookie-store'
import { resetDatabase } from '../helpers/db'

/**
 * Billing end to end, with the Stripe SDK module mocked: the flag-off invariant (the
 * routes 404 and the SDK is never constructed), the checkout contract under the flag,
 * the three-event webhook mapping, and the bad-signature 400 with zero writes.
 *
 * `constructEvent` is mocked too — signature *verification* is Stripe's code, not ours;
 * what this suite owns is what the route does around it.
 */

const { FakeStripe, stripeState, activeStore } = vi.hoisted(() => {
  const stripeState = {
    event: null as unknown,
    constructShouldFail: false,
    createCalls: [] as unknown[],
    sessionUrl: 'https://checkout.stripe.com/c/pay/test-session',
  }

  class FakeStripe {
    static constructions = 0
    readonly key: string
    checkout = {
      sessions: {
        create: async (args: unknown) => {
          stripeState.createCalls.push(args)
          return { id: 'cs_test_1', url: stripeState.sessionUrl }
        },
      },
    }
    webhooks = {
      constructEvent: (_rawBody: string, _signature: string, _secret: string) => {
        if (stripeState.constructShouldFail) {
          throw new Error('No signatures found matching the expected signature')
        }
        return stripeState.event
      },
    }

    constructor(key: string) {
      this.key = key
      FakeStripe.constructions += 1
    }
  }

  return { FakeStripe, stripeState, activeStore: { current: undefined as unknown } }
})

vi.mock('stripe', () => ({ default: FakeStripe }))
vi.mock('next/headers', () => ({ cookies: () => Promise.resolve(activeStore.current) }))

const { POST: checkoutPost } = await import('@/app/api/billing/checkout/route')
const { POST: webhookPost } = await import('@/app/api/billing/webhook/route')
const { POST: register } = await import('@/app/api/auth/register/route')

const BILLING_VARS = ['BILLING_ENABLED', 'STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET', 'STRIPE_PRICE_ID'] as const
const savedEnv = new Map<string, string | undefined>()

function setBillingEnv(on: boolean): void {
  // Record the pre-test values once, so afterEach can restore them exactly.
  for (const name of BILLING_VARS) {
    if (!savedEnv.has(name)) savedEnv.set(name, process.env[name])
  }
  if (on) {
    process.env.BILLING_ENABLED = 'true'
    process.env.STRIPE_SECRET_KEY = 'sk_test_abc'
    process.env.STRIPE_WEBHOOK_SECRET = 'whsec_abc'
    process.env.STRIPE_PRICE_ID = 'price_test_15'
  } else {
    for (const name of BILLING_VARS) delete process.env[name]
  }
}

afterEach(() => {
  for (const name of BILLING_VARS) {
    const value = savedEnv.get(name)
    if (value === undefined) delete process.env[name]
    else process.env[name] = value
    savedEnv.delete(name)
  }
})

function jsonRequest(body: unknown): Request {
  return new Request('http://localhost/api', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
}

function rawRequest(body: string, signature?: string): Request {
  return new Request('http://localhost/api/billing/webhook', {
    method: 'POST',
    headers: signature ? { 'stripe-signature': signature } : {},
    body,
  })
}

async function seedUser(email: string): Promise<FakeCookieStore> {
  const store = new FakeCookieStore()
  activeStore.current = store
  const response = await register(jsonRequest({ email, password: 'a-strong-passphrase' }))
  expect(response.status).toBe(201)
  return store
}

async function userRow(userId: string): Promise<typeof users.$inferSelect> {
  const rows = await getDb().select().from(users).where(eq(users.id, userId)).limit(1)
  const row = rows[0]
  if (!row) throw new Error(`user ${userId} not found in test database`)
  return row
}

async function registerAndGetUserId(email: string): Promise<{ store: FakeCookieStore; userId: string }> {
  const store = await seedUser(email)
  const { GET: me } = await import('@/app/api/auth/me/route')
  const response = await me()
  const body = (await response.json()) as { user: { id: string } }
  return { store, userId: body.user.id }
}

beforeEach(async () => {
  setBillingEnv(false)
  activeStore.current = new FakeCookieStore()
  stripeState.createCalls = []
  stripeState.event = null
  stripeState.constructShouldFail = false
  await resetDatabase()
})

describe('flag off (the deploy default)', () => {
  it('404s the checkout route before any auth or work', async () => {
    const response = await checkoutPost()
    expect(response.status).toBe(404)
  })

  it('404s the webhook route', async () => {
    const response = await webhookPost(rawRequest('{}', 'sig'))
    expect(response.status).toBe(404)
  })

  it('never constructs the Stripe client', async () => {
    await checkoutPost()
    await webhookPost(rawRequest('{}', 'sig'))
    expect(FakeStripe.constructions).toBe(0)
  })
})

describe('checkout (flag on, Stripe mocked)', () => {
  beforeEach(() => setBillingEnv(true))

  it('creates a subscription session for the signed-in user and returns its URL', async () => {
    const { store, userId } = await registerAndGetUserId('buyer@example.com')
    activeStore.current = store

    const response = await checkoutPost()
    expect(response.status).toBe(200)
    await expect(response.json()).resolves.toEqual({ url: stripeState.sessionUrl })

    expect(stripeState.createCalls).toHaveLength(1)
    const args = stripeState.createCalls[0] as Record<string, unknown>
    expect(args.mode).toBe('subscription')
    expect(args.line_items).toEqual([{ price: 'price_test_15', quantity: 1 }])
    expect(args.metadata).toEqual({ userId })
    expect(args.client_reference_id).toBe(userId)
    expect(args.success_url).toContain('/settings?billing=success')
    expect(args.cancel_url).toContain('/settings?billing=cancelled')
  })

  it('rejects an unauthenticated request', async () => {
    activeStore.current = new FakeCookieStore()
    const response = await checkoutPost()
    expect(response.status).toBe(401)
    expect(stripeState.createCalls).toHaveLength(0)
  })
})

describe('webhook mapping (flag on, Stripe mocked)', () => {
  beforeEach(() => setBillingEnv(true))

  it('maps checkout.session.completed to a paid plan with the stripe ids', async () => {
    const { userId } = await registerAndGetUserId('buyer@example.com')
    stripeState.event = {
      id: 'evt_1',
      type: 'checkout.session.completed',
      data: {
        object: {
          id: 'cs_test_1',
          metadata: { userId },
          customer: 'cus_123',
          subscription: 'sub_123',
        },
      },
    }

    const response = await webhookPost(rawRequest('raw-body', 'sig_valid'))
    expect(response.status).toBe(200)

    const row = await userRow(userId)
    expect(row.plan).toBe('paid')
    expect(row.stripeCustomerId).toBe('cus_123')
    expect(row.stripeSubscriptionId).toBe('sub_123')
  })

  it('maps customer.subscription.updated via the customer-id fallback and stores the period end', async () => {
    const { userId } = await registerAndGetUserId('buyer@example.com')
    await getDb().update(users).set({ stripeCustomerId: 'cus_123' }).where(eq(users.id, userId))
    stripeState.event = {
      id: 'evt_2',
      type: 'customer.subscription.updated',
      data: {
        object: {
          id: 'sub_123',
          status: 'active',
          customer: 'cus_123',
          current_period_end: 1_900_000_000,
          metadata: {},
        },
      },
    }

    const response = await webhookPost(rawRequest('raw-body', 'sig_valid'))
    expect(response.status).toBe(200)

    const row = await userRow(userId)
    expect(row.plan).toBe('paid')
    expect(row.currentPeriodEnd).toEqual(new Date(1_900_000_000_000))
  })

  it('maps a non-active subscription update back to free', async () => {
    const { userId } = await registerAndGetUserId('buyer@example.com')
    await getDb()
      .update(users)
      .set({ plan: 'paid', stripeCustomerId: 'cus_123' })
      .where(eq(users.id, userId))
    stripeState.event = {
      id: 'evt_2b',
      type: 'customer.subscription.updated',
      data: {
        object: {
          id: 'sub_123',
          status: 'past_due',
          customer: 'cus_123',
          metadata: {},
        },
      },
    }

    await webhookPost(rawRequest('raw-body', 'sig_valid'))
    expect((await userRow(userId)).plan).toBe('free')
  })

  it('maps customer.subscription.deleted to free while keeping the account', async () => {
    const { userId } = await registerAndGetUserId('buyer@example.com')
    await getDb()
      .update(users)
      .set({ plan: 'paid', stripeCustomerId: 'cus_123', stripeSubscriptionId: 'sub_123' })
      .where(eq(users.id, userId))
    stripeState.event = {
      id: 'evt_3',
      type: 'customer.subscription.deleted',
      data: {
        object: {
          id: 'sub_123',
          status: 'canceled',
          customer: 'cus_123',
          metadata: {},
        },
      },
    }

    const response = await webhookPost(rawRequest('raw-body', 'sig_valid'))
    expect(response.status).toBe(200)

    const row = await userRow(userId)
    expect(row.plan).toBe('free')
    expect(row.stripeSubscriptionId).toBeNull()
    expect(row.currentPeriodEnd).toBeNull()
    // User data is kept: the row and its catalogue relationships survive the cancel.
    expect(row.email).toBe('buyer@example.com')
  })

  it('returns 400 with zero writes on a bad signature', async () => {
    const { userId } = await registerAndGetUserId('buyer@example.com')
    stripeState.constructShouldFail = true

    const response = await webhookPost(rawRequest('forged-body', 'sig_bad'))
    expect(response.status).toBe(400)

    const row = await userRow(userId)
    expect(row.plan).toBe('free')
    expect(row.stripeCustomerId).toBeNull()
    expect(row.stripeSubscriptionId).toBeNull()
  })

  it('rejects a missing signature header', async () => {
    await registerAndGetUserId('buyer@example.com')
    stripeState.event = { id: 'evt_x', type: 'checkout.session.completed', data: { object: {} } }

    const response = await webhookPost(rawRequest('raw-body'))
    expect(response.status).toBe(400)
  })

  it('acknowledges unmapped event types without writing', async () => {
    const { userId } = await registerAndGetUserId('buyer@example.com')
    stripeState.event = { id: 'evt_4', type: 'invoice.paid', data: { object: {} } }

    const response = await webhookPost(rawRequest('raw-body', 'sig_valid'))
    expect(response.status).toBe(200)
    expect((await userRow(userId)).plan).toBe('free')
  })
})
