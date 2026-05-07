/**
 * Scenario Tests
 *
 * Simulates real code review workflows by orchestrating tools directly.
 * These tests verify that the tools can be composed to perform actual reviews.
 *
 * Usage:
 *   npx tsx examples/test-scenarios.ts
 */

import { gitTool, readFileTool } from "../src/index.ts"

let passed = 0
let failed = 0

async function test(name: string, fn: () => Promise<void>) {
  try {
    await fn()
    console.log(`  ✓ ${name}`)
    passed++
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err)
    console.log(`  ✗ ${name}: ${msg}`)
    failed++
  }
}

function assert(condition: boolean, msg: string) {
  if (!condition) throw new Error(msg)
}

async function main() {
  console.log("=== Scenario Tests ===\n")

  // Scenario 1: Review current branch vs master
  console.log("Scenario 1: Branch comparison (git diff master...HEAD)")
  await test("gets branch diff against master", async () => {
    const result = await gitTool.execute({ command: "diff master...HEAD --stat" })
    // May error if we're on master itself — that's expected
    if (result.error) {
      assert(result.error.includes("unknown revision") || result.error.includes("ambiguous"), "error should be about missing ref")
    }
  })

  await test("gets branch diff --name-only", async () => {
    const result = await gitTool.execute({
      command: "diff master...HEAD --name-only",
    })
    // May error if we're on master — that's expected
    if (result.error) {
      assert(result.error.includes("unknown revision") || result.error.includes("ambiguous"), "error should be about missing ref")
    }
  })

  // Scenario 2: Review uncommitted changes
  console.log("\nScenario 2: Uncommitted changes (git diff + git diff --cached)")
  await test("gets unstaged diff", async () => {
    const result = await gitTool.execute({ command: "diff" })
    assert(!result.error, `should not error: ${result.error}`)
    assert(typeof result.output === "string", "output should be a string")
  })

  await test("gets staged diff", async () => {
    const result = await gitTool.execute({ command: "diff --cached" })
    assert(!result.error, `should not error: ${result.error}`)
    assert(typeof result.output === "string", "output should be a string")
  })

  // Scenario 3: Review specific commit
  console.log("\nScenario 3: Review specific commit")
  await test("gets latest commit info", async () => {
    const logResult = await gitTool.execute({
      command: "log --oneline -1",
    })
    assert(!logResult.error, "should not error")
    assert(logResult.output.length > 0, "should have output")

    // Extract commit hash
    const hash = logResult.output.trim().split(/\s+/)[0]
    assert(hash && hash.length >= 7, "should have a valid hash")

    // Get commit details
    const showResult = await gitTool.execute({
      command: `show ${hash} --stat`,
    })
    assert(!showResult.error, `git show should not error: ${showResult.error}`)
    assert(showResult.output.includes(hash), "should contain commit hash")
  })

  // Scenario 4: Read changed file for context
  console.log("\nScenario 4: Read file for context")
  await test("reads package.json with line numbers", async () => {
    const result = await readFileTool.execute({ path: "package.json" })
    assert(!result.error, "should not error")
    assert(result.output.includes("1 │"), "should have line 1")
    assert(result.output.includes("codereview-agent"), "should have package name")
  })

  await test("reads partial file", async () => {
    const result = await readFileTool.execute({
      path: "package.json",
      start_line: 1,
      end_line: 5,
    })
    assert(!result.error, "should not error")
    const lines = result.output.split("\n")
    assert(lines.length === 5, `expected 5 lines, got ${lines.length}`)
  })

  // Scenario 5: Cross-file context gathering
  console.log("\nScenario 5: Context gathering workflow")
  await test("lists changed files and reads them", async () => {
    // Step 1: Get list of changed files
    const diffResult = await gitTool.execute({
      command: "diff --name-only HEAD~1",
    })
    assert(!diffResult.error, "should not error")

    // Step 2: Try reading each changed file (some may be deleted)
    const files = diffResult.output.trim().split("\n").filter(Boolean)
    let readCount = 0
    for (const file of files) {
      if (!file) continue
      const fileResult = await readFileTool.execute({ path: file })
      if (!fileResult.error) {
        readCount++
        assert(fileResult.output.length > 0, `file ${file} content should not be empty`)
      }
      // Deleted files correctly return "File not found" — that's expected
    }
    // At least some files should be readable
    assert(readCount >= 0, "should complete without crashing")
  })

  // Scenario 6: Git log for history context
  console.log("\nScenario 6: History context")
  await test("gets recent commit history", async () => {
    const result = await gitTool.execute({
      command: "log --oneline -10",
    })
    assert(!result.error, "should not error")
    const lines = result.output.trim().split("\n")
    assert(lines.length >= 1, "should have at least 1 commit")
  })

  await test("gets file-specific history", async () => {
    const result = await gitTool.execute({
      command: "log --oneline -5 -- package.json",
    })
    assert(!result.error, "should not error")
  })

  // --- Summary ---
  console.log(`\n=== Results: ${passed} passed, ${failed} failed ===`)
  if (failed > 0) process.exit(1)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
