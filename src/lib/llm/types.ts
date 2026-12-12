/**
 * The provider adapter interface. Every LLM backend (Groq, OpenAI, Anthropic, ...)
 * implements this one shape, so the summarization job never branches on which provider
 * is active — swapping providers is a config change (`LLM_PROVIDER`), never a code change.
 */

export interface LLMMessage {
  role: 'system' | 'user'
  content: string
}

export interface LLMCompletionRequest {
  messages: LLMMessage[]
  /** Low temperature: summaries are meant to be grounded, not creative. */
  temperature?: number
  maxTokens?: number
}

/**
 * Token counts as reported by the provider's own usage field. These are what
 * `src/lib/llm/pricing.ts` prices — never a local re-estimate, which would drift from
 * what the provider actually bills.
 */
export interface LLMTokenUsage {
  promptTokens: number
  completionTokens: number
}

export interface LLMCompletionResult {
  text: string
  /**
   * Null when the provider omitted usage data (some error-path and mock responses do).
   * Null, not zero: an unmeasured call must not be priced as a free one.
   */
  usage: LLMTokenUsage | null
}

export interface LLMProvider {
  /** Short identifier for logging and for the `summaries.model` column, e.g. `groq`. */
  readonly name: string
  /** The concrete model in use, e.g. `openai/gpt-oss-120b`. */
  readonly model: string
  /** Runs one completion and returns its text plus the provider's token usage. */
  complete(request: LLMCompletionRequest): Promise<LLMCompletionResult>
}
