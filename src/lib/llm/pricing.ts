/**
 * Per-provider pricing constants — THE one file to edit when prices move.
 *
 * Numbers are list prices per million tokens (from training data, verified nowhere this
 * session — re-check against the provider's pricing page when they look stale). They only
 * ever produce estimates: the real invoice is the source of truth, and the strategy-doc
 * gate tolerates a small estimate error.
 */

export interface ModelPrice {
  inputUsdPerMillionTokens: number
  outputUsdPerMillionTokens: number
}

/** Exact matches win, keyed by the model string the adapter sends. */
export const MODEL_PRICING: Record<string, ModelPrice> = {
  // Groq's listing for OpenAI's open-weights model.
  'openai/gpt-oss-120b': { inputUsdPerMillionTokens: 0.15, outputUsdPerMillionTokens: 0.75 },
  'gpt-4o-mini': { inputUsdPerMillionTokens: 0.15, outputUsdPerMillionTokens: 0.6 },
  'claude-3-5-haiku-20241022': { inputUsdPerMillionTokens: 0.8, outputUsdPerMillionTokens: 4.0 },
}

/** Used when a model string has no exact entry (custom `LLM_MODEL_OVERRIDE`s). */
export const PROVIDER_FALLBACK_PRICING: Record<string, ModelPrice> = {
  groq: { inputUsdPerMillionTokens: 0.15, outputUsdPerMillionTokens: 0.75 },
  openai: { inputUsdPerMillionTokens: 0.15, outputUsdPerMillionTokens: 0.6 },
  anthropic: { inputUsdPerMillionTokens: 0.8, outputUsdPerMillionTokens: 4.0 },
}

/**
 * Self-hosted faster-whisper has no API bill; its cost is the VM it runs on. The strategy
 * doc anchors a ~$5/month VM, which at a couple thousand transcribed audio-minutes per
 * month works out to roughly this rate. Deliberately conservative — revisit with real
 * utilization numbers, not vibes.
 */
export const TRANSCRIPTION_USD_PER_AUDIO_MINUTE = 0.0025

/**
 * Prices one completion. Returns null when no pricing entry matches — the caller stores
 * null and the aggregation reports unpriced calls, because a fake 0 would hide real spend.
 */
export function estimateLLMCostUsd(
  provider: string,
  model: string,
  usage: { promptTokens: number; completionTokens: number },
): number | null {
  const price = MODEL_PRICING[model] ?? PROVIDER_FALLBACK_PRICING[provider]
  if (!price) return null
  return (
    (usage.promptTokens / 1_000_000) * price.inputUsdPerMillionTokens +
    (usage.completionTokens / 1_000_000) * price.outputUsdPerMillionTokens
  )
}

/** Prices one transcription from its audio duration in minutes. */
export function estimateTranscriptionCostUsd(audioMinutes: number): number {
  return audioMinutes * TRANSCRIPTION_USD_PER_AUDIO_MINUTE
}
