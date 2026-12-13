import { afterEach, describe, expect, it } from 'vitest'
import { billingEnabled, stripePriceId, stripeSecretKey, stripeWebhookSecret } from '@/lib/env'

/**
 * The billing env accessors. `billingEnabled` decides whether anything Stripe-related
 * may run at all, so its parsing is pinned here: the default is off, and only an
 * explicit "true" turns it on. The three required values throw naming the variable —
 * but only when read, so builds and tests without Stripe env never throw.
 */

const BILLING_VARS = ['BILLING_ENABLED', 'STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET', 'STRIPE_PRICE_ID'] as const

const saved = new Map<string, string | undefined>()

afterEach(() => {
  for (const name of BILLING_VARS) {
    const value = saved.get(name)
    if (value === undefined) delete process.env[name]
    else process.env[name] = value
    saved.delete(name)
  }
})

function setVar(name: (typeof BILLING_VARS)[number], value: string | undefined): void {
  saved.set(name, process.env[name])
  if (value === undefined) delete process.env[name]
  else process.env[name] = value
}

describe('billingEnabled', () => {
  it('is false when the variable is unset', () => {
    setVar('BILLING_ENABLED', undefined)
    expect(billingEnabled()).toBe(false)
  })

  it('is true only for an explicit true, however it is capitalized or padded', () => {
    for (const value of ['true', 'TRUE', ' True ', 'tRuE']) {
      setVar('BILLING_ENABLED', value)
      expect(billingEnabled()).toBe(true)
    }
  })

  it('stays false for any other value', () => {
    for (const value of ['false', '1', 'yes', 'on', ' ']) {
      setVar('BILLING_ENABLED', value)
      expect(billingEnabled()).toBe(false)
    }
  })
})

describe('stripe accessors', () => {
  it('throw naming the variable when it is missing', () => {
    for (const [accessor, name] of [
      [stripeSecretKey, 'STRIPE_SECRET_KEY'],
      [stripeWebhookSecret, 'STRIPE_WEBHOOK_SECRET'],
      [stripePriceId, 'STRIPE_PRICE_ID'],
    ] as const) {
      setVar(name, undefined)
      expect(() => accessor()).toThrow(name)
    }
  })

  it('return the configured values once set', () => {
    setVar('STRIPE_SECRET_KEY', 'sk_test_123')
    setVar('STRIPE_WEBHOOK_SECRET', 'whsec_123')
    setVar('STRIPE_PRICE_ID', 'price_123')

    expect(stripeSecretKey()).toBe('sk_test_123')
    expect(stripeWebhookSecret()).toBe('whsec_123')
    expect(stripePriceId()).toBe('price_123')
  })
})
