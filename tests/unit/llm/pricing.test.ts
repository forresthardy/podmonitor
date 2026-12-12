import { describe, expect, it } from 'vitest'
import {
  estimateLLMCostUsd,
  estimateTranscriptionCostUsd,
  MODEL_PRICING,
  PROVIDER_FALLBACK_PRICING,
  TRANSCRIPTION_USD_PER_AUDIO_MINUTE,
} from '@/lib/llm/pricing'

/**
 * Pure math over the pricing constants — no database, no provider. The constants
 * themselves are estimates by design; what matters here is that the lookup order
 * (exact model, then provider fallback, then null) and the arithmetic are right.
 */

describe('estimateLLMCostUsd', () => {
  it('prices an exact model match from its per-million-token rates', () => {
    const price = MODEL_PRICING['claude-3-5-haiku-20241022']
    if (!price) throw new Error('expected a haiku pricing entry')

    const cost = estimateLLMCostUsd('anthropic', 'claude-3-5-haiku-20241022', {
      promptTokens: 1_000_000,
      completionTokens: 1_000_000,
    })

    expect(cost).toBeCloseTo(
      price.inputUsdPerMillionTokens + price.outputUsdPerMillionTokens,
      10,
    )
  })

  it('falls back to provider pricing for an unknown model string', () => {
    const fallback = PROVIDER_FALLBACK_PRICING.groq
    if (!fallback) throw new Error('expected a groq fallback entry')

    const cost = estimateLLMCostUsd('groq', 'some/custom-override-model', {
      promptTokens: 2_000_000,
      completionTokens: 0,
    })

    expect(cost).toBeCloseTo(fallback.inputUsdPerMillionTokens * 2, 10)
  })

  it('returns null for an unknown provider and model instead of pricing it as free', () => {
    expect(
      estimateLLMCostUsd('mystery-provider', 'mystery-model', {
        promptTokens: 100,
        completionTokens: 100,
      }),
    ).toBeNull()
  })

  it('prices small token counts proportionally, not rounded away', () => {
    const cost = estimateLLMCostUsd('groq', 'openai/gpt-oss-120b', {
      promptTokens: 1000,
      completionTokens: 1000,
    })

    expect(cost).not.toBeNull()
    expect(cost).toBeGreaterThan(0)
    expect(cost).toBeLessThan(0.001)
  })
})

describe('estimateTranscriptionCostUsd', () => {
  it('is linear in audio minutes at the constant rate', () => {
    expect(estimateTranscriptionCostUsd(0)).toBe(0)
    expect(estimateTranscriptionCostUsd(120)).toBeCloseTo(120 * TRANSCRIPTION_USD_PER_AUDIO_MINUTE, 10)
  })
})
