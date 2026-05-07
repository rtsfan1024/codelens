import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { Agent } from "simple-agent"
import { readFileTool } from "./tools/read-file.js"
import { writeFileTool } from "./tools/write-file.js"
import { gitTool } from "./tools/git.js"
import { ghTool } from "./tools/gh.js"
import { giteeTool } from "./tools/gitee.js"
import type { CodeReviewAgentOptions } from "./types.js"

const systemPrompt = readFileSync(
  resolve(import.meta.dirname, "../prompts/system.md"),
  "utf-8",
)

export interface CodeReviewAgentInstance {
  agent: Agent
}

export function createCodeReviewAgent(
  options?: CodeReviewAgentOptions,
): CodeReviewAgentInstance {
  // Use Agent directly (not createAgent) to support onEvent callback.
  // createAgent's FullAgentConfig does not include onEvent.
  const agent = new Agent({
    model: options?.model ?? "gpt-4o",
    apiKey: options?.apiKey,
    baseURL: options?.baseURL,
    systemPrompt,
    tools: [readFileTool, writeFileTool, gitTool, ghTool, giteeTool],
    maxSteps: options?.maxSteps ?? 50,
    maxTokens: options?.maxTokens ?? 4096,
    temperature: options?.temperature,
    timeout: options?.timeout,
    onEvent: options?.onEvent,
  })

  return { agent }
}
