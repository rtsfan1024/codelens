#!/usr/bin/env node

/**
 * CLI entry point for codereview-agent.
 *
 * Usage:
 *   codereview "帮我 review 当前的改动"
 *   codereview "review PR 42"
 *   codereview                          # defaults to "review 当前的改动"
 */

import { createCodeReviewAgent } from "./agent.js"
import type { CodeReviewAgentOptions } from "./types.js"

function printEvent(event: { type: string; [k: string]: unknown }) {
  switch (event.type) {
    case "text":
      process.stdout.write((event as { type: "text"; text: string }).text)
      break
    case "tool_call": {
      const e = event as { type: "tool_call"; name: string; args: unknown }
      process.stderr.write(`\n[Tool] ${e.name}(${JSON.stringify(e.args)})\n`)
      break
    }
    case "tool_result": {
      const e = event as { type: "tool_result"; result: string }
      process.stderr.write(
        `[Result] ${e.result.slice(0, 200)}${e.result.length > 200 ? "..." : ""}\n`,
      )
      break
    }
  }
}

async function main() {
  const request = process.argv[2] ?? "帮我 review 当前的改动"

  const opts: CodeReviewAgentOptions = {
    model: process.env.OPENAI_MODEL ?? "gpt-4o",
  }

  if (process.env.OPENAI_API_KEY) opts.apiKey = process.env.OPENAI_API_KEY
  if (process.env.OPENAI_BASE_URL) opts.baseURL = process.env.OPENAI_BASE_URL

  process.stderr.write(`Starting code review (${opts.model})...\n`)

  const { agent } = createCodeReviewAgent(opts)

  // Try streaming first, fall back to non-streaming on connection errors
  try {
    let steps = 0
    for await (const event of agent.stream(request)) {
      printEvent(event)
      if (event.type === "step_end") steps = (event as { type: "step_end"; step: number }).step
      if (event.type === "error") {
        throw (event as { type: "error"; error: Error }).error
      }
    }
    process.stderr.write(`\n--- Steps: ${steps} ---\n`)
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    if (msg.includes("ECONNRESET") || msg.includes("Connection") || msg.includes("timeout")) {
      process.stderr.write(`\nStreaming failed (${msg}), falling back to non-streaming mode...\n`)
      const onEvent = (event: { type: string; [k: string]: unknown }) => printEvent(event)
      const fallbackOpts: CodeReviewAgentOptions = { ...opts, onEvent }
      const { agent: fallbackAgent } = createCodeReviewAgent(fallbackOpts)
      const result = await fallbackAgent.run(request)
      process.stderr.write(`\n--- Steps: ${result.steps} ---\n`)
    } else {
      throw err
    }
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
