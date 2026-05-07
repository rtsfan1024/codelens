/**
 * Tool Verification Test
 *
 * Tests that all four tools work correctly without needing an LLM.
 * Run from the project root or any git repository.
 *
 * Usage:
 *   npx tsx examples/test-tools.ts
 */

import { readFileTool, writeFileTool, gitTool, ghTool } from "../src/index.ts"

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
  console.log("=== Tool Tests ===\n")

  // --- read_file ---
  console.log("read_file:")
  await test("reads an existing file with line numbers", async () => {
    const result = await readFileTool.execute({ path: "package.json" })
    assert(result.output.length > 0, "output should not be empty")
    assert(result.output.includes("codereview-agent"), "should contain package name")
    assert(result.output.includes("│"), "should have line numbers")
    assert(!result.error, "should have no error")
  })

  await test("rejects absolute paths", async () => {
    const result = await readFileTool.execute({ path: "/etc/passwd" })
    assert(result.error !== undefined, "should have error")
    assert(result.error!.includes("not allowed"), "should mention not allowed")
  })

  await test("rejects path traversal", async () => {
    const result = await readFileTool.execute({ path: "../package.json" })
    assert(result.error !== undefined, "should have error")
  })

  await test("reports missing file", async () => {
    const result = await readFileTool.execute({ path: "nonexistent.txt" })
    assert(result.error !== undefined, "should have error")
    assert(result.error!.includes("File not found"), "should say file not found")
  })

  await test("supports partial reads with line range", async () => {
    const result = await readFileTool.execute({
      path: "package.json",
      start_line: 1,
      end_line: 3,
    })
    const lines = result.output.split("\n")
    assert(lines.length === 3, `expected 3 lines, got ${lines.length}`)
  })

  // --- write_file ---
  console.log("\nwrite_file:")
  await test("writes a file successfully", async () => {
    const result = await writeFileTool.execute({
      path: ".test-output.txt",
      content: "hello from test",
    })
    assert(result.output.includes("Successfully wrote"), "should confirm write")
    assert(!result.error, "should have no error")
  })

  await test("rejects absolute paths", async () => {
    const result = await writeFileTool.execute({
      path: "/tmp/test.txt",
      content: "nope",
    })
    assert(result.error !== undefined, "should have error")
  })

  await test("rejects path traversal", async () => {
    const result = await writeFileTool.execute({
      path: "../evil.txt",
      content: "nope",
    })
    assert(result.error !== undefined, "should have error")
  })

  // Clean up
  const { unlinkSync } = await import("node:fs")
  try { unlinkSync(".test-output.txt") } catch { /* ignore */ }

  // --- git ---
  console.log("\ngit:")
  await test("runs git status", async () => {
    const result = await gitTool.execute({ command: "status --short" })
    assert(result.output.length > 0, "output should not be empty")
    assert(!result.error, "should have no error")
  })

  await test("runs git log", async () => {
    const result = await gitTool.execute({ command: "log --oneline -3" })
    assert(result.output.length > 0, "output should not be empty")
    assert(!result.error, "should have no error")
  })

  await test("runs git branch", async () => {
    const result = await gitTool.execute({ command: "branch --show-current" })
    assert(result.output.length > 0, "should show current branch")
    assert(!result.error, "should have no error")
  })

  await test("blocks write commands", async () => {
    const result = await gitTool.execute({ command: "commit -m test" })
    assert(result.error !== undefined, "should have error")
    assert(result.error!.includes("not allowed"), "should say not allowed")
  })

  await test("blocks push commands", async () => {
    const result = await gitTool.execute({ command: "push origin main" })
    assert(result.error !== undefined, "should have error")
  })

  await test("blocks --exec flag", async () => {
    const result = await gitTool.execute({
      command: "log --exec='rm -rf /'",
    })
    assert(result.error !== undefined, "should have error")
  })

  // --- gh ---
  console.log("\ngh:")
  await test("blocks non-whitelisted commands", async () => {
    const result = await ghTool.execute({ command: "repo delete owner/repo" })
    assert(result.error !== undefined, "should have error")
    assert(result.error!.includes("not allowed"), "should say not allowed")
  })

  await test("blocks pr merge", async () => {
    const result = await ghTool.execute({ command: "pr merge 123" })
    assert(result.error !== undefined, "should have error")
  })

  // Note: actual gh commands need auth, so we just test the whitelist
  console.log("  (skipping actual gh calls — need GitHub auth)")

  // --- Summary ---
  console.log(`\n=== Results: ${passed} passed, ${failed} failed ===`)
  if (failed > 0) process.exit(1)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
