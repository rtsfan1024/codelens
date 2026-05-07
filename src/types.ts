import type { AgentEvent, Tool } from "simple-agent"

export type { AgentEvent, Tool }

export interface CodeReviewAgentOptions {
  model?: string
  apiKey?: string
  baseURL?: string
  maxSteps?: number
  maxTokens?: number
  temperature?: number
  /** Request timeout in milliseconds. Defaults to 300_000 (5 min). */
  timeout?: number
  onEvent?: (event: AgentEvent) => void
}
