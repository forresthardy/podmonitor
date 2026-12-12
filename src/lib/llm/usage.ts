import type { Database } from '@/db/client'
import { llmUsage } from '@/db/schema'
import { estimateLLMCostUsd } from './pricing'
import type { LLMCompletionRequest, LLMProvider } from './types'

/**
 * Usage capture for LLM adapter calls.
 *
 * `withUsageRecording` wraps any `LLMProvider` and writes one `llm_usage` row per
 * successful completion: provider, model, the provider's own token counts, wall-clock
 * latency, and a cost estimate from `./pricing`. Jobs wrap the provider they were about
 * to use anyway, so no call site changes shape and no adapter learns about the database.
 */

/** Pipeline stages that make billable calls. Kept as a union so typos fail typecheck. */
export type LlmUsagePurpose = 'summarize' | 'relation' | 'transcribe'

export interface LlmUsageEntry {
  purpose: LlmUsagePurpose
  provider: string
  model: string
  promptTokens: number
  completionTokens: number
  /** Null when the pricing table has no entry for this provider/model. */
  estimatedCostUsd: number | null
  latencyMs: number | null
  audioMinutes?: number
  /** Null when one call served many users (fan-out summarization). */
  userId?: string | null
  metadata?: Record<string, unknown>
}

export async function recordLLMUsage(db: Database, entry: LlmUsageEntry): Promise<void> {
  await db.insert(llmUsage).values({
    purpose: entry.purpose,
    provider: entry.provider,
    model: entry.model,
    promptTokens: entry.promptTokens,
    completionTokens: entry.completionTokens,
    estimatedCostUsd: entry.estimatedCostUsd,
    latencyMs: entry.latencyMs,
    ...(entry.audioMinutes === undefined ? {} : { audioMinutes: entry.audioMinutes }),
    userId: entry.userId ?? null,
    metadata: entry.metadata,
  })
}

export interface UsageRecordingContext {
  db: Database
  purpose: LlmUsagePurpose
  /** Attribute the cost to one user; omit for fan-out calls that serve many. */
  userId?: string
  metadata?: Record<string, unknown>
}

export function withUsageRecording(provider: LLMProvider, context: UsageRecordingContext): LLMProvider {
  return {
    name: provider.name,
    model: provider.model,
    async complete(request: LLMCompletionRequest) {
      const startedAt = Date.now()
      const result = await provider.complete(request)
      const latencyMs = Date.now() - startedAt

      const estimatedCostUsd = result.usage
        ? estimateLLMCostUsd(provider.name, provider.model, result.usage)
        : null

      try {
        await recordLLMUsage(context.db, {
          purpose: context.purpose,
          provider: provider.name,
          model: provider.model,
          promptTokens: result.usage?.promptTokens ?? 0,
          completionTokens: result.usage?.completionTokens ?? 0,
          estimatedCostUsd,
          latencyMs,
          userId: context.userId ?? null,
          metadata: context.metadata,
        })
      } catch (error) {
        // Surfaced, not swallowed: a failed usage write must be diagnosable, but must
        // not fail the pipeline job whose real work (the completion) already succeeded.
        console.error(`[llm-usage] failed to record ${context.purpose} usage`, error)
      }

      return result
    },
  }
}
