/**
 * Basic Code Review Example
 *
 * Reviews uncommitted changes in the current repository.
 *
 * Usage:
 *   OPENAI_API_KEY=sk-xxx npx tsx examples/basic-review.ts
 */

import { createCodeReviewAgent } from "../src/index.js"

async function main() {
  const userRequest = process.argv[2] ?? "帮我 review 当前的改动"

  const { agent } = await createCodeReviewAgent({
    model: process.env.OPENAI_MODEL ?? "gpt-4o",
    apiKey: process.env.OPENAI_API_KEY,
    baseURL: process.env.OPENAI_BASE_URL,
    onEvent: (event) => {
      switch (event.type) {
        case "text":
          process.stdout.write(event.text)
          break
        case "tool_call":
          console.log(`\n[Tool] ${event.name}(${JSON.stringify(event.args)})`)
          break
        case "tool_result":
          console.log(`[Result] ${event.result.slice(0, 200)}${event.result.length > 200 ? "..." : ""}`)
          break
      }
    },
  })

  const result = await agent.run(userRequest)

  console.log("\n\n=== Done ===")
  console.log(
    `Steps: ${result.steps}, Tokens: ${result.usage.inputTokens + result.usage.outputTokens}`,
  )
}

main().catch(console.error)
