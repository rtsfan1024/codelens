/**
 * End-to-End Integration Test
 *
 * Creates a temp git repo with intentionally buggy code, runs the
 * codereview-agent against it, and verifies the LLM produces a
 * structured review that catches real issues.
 *
 * Usage:
 *   OPENAI_API_KEY=sk-xxx npx tsx examples/test-e2e.ts
 *
 * Options:
 *   OPENAI_MODEL=gpt-4o-mini  — use a cheaper model for testing
 *   OPENAI_BASE_URL=...       — custom API endpoint
 */

import { mkdirSync, writeFileSync, rmSync } from "node:fs"
import { execSync } from "node:child_process"
import { resolve } from "node:path"
import { createCodeReviewAgent } from "../src/index.js"

const TEST_DIR = resolve(import.meta.dirname, "../.test-e2e-repo")
const ORIGINAL_CWD = process.cwd()

// --- Buggy test code that the LLM should catch ---

const BUGGY_AUTH_TS = `
import { createHmac } from "node:crypto"

interface User {
  id: string
  email: string
  password: string
  role: "admin" | "user"
}

const users: User[] = []

export function createUser(email: string, password: string): User {
  const user: User = {
    id: Math.random().toString(36).slice(2),
    email,
    password,  // Bug: storing plaintext password
    role: "user",
  }
  users.push(user)
  return user
}

export function authenticate(email: string, password: string): User | null {
  const user = users.find(u => u.email === email)
  if (user && user.password === password) {
    return user  // Bug: returns full user object including password
  }
  return null
}

export function getUserById(id: string): User {
  const user = users.find(u => u.id === id)
  return user!  // Bug: non-null assertion, will crash if user not found
}

export function promoteToAdmin(userId: string): void {
  const user = getUserById(userId)
  user.role = "admin"  // Bug: no authorization check, anyone can promote
}
`

const BUGGY_API_TS = `
import { authenticate, getUserById, createUser } from "./auth.ts"
import * as http from "node:http"

const server = http.createServer((req, res) => {
  const url = new URL(req.url ?? "/", \`http://\${req.headers.host}\`)

  if (url.pathname === "/login" && req.method === "POST") {
    let body = ""
    req.on("data", chunk => body += chunk)
    req.on("end", () => {
      const { email, password } = JSON.parse(body)
      const user = authenticate(email, password)
      if (user) {
        res.writeHead(200, { "Content-Type": "application/json" })
        res.end(JSON.stringify(user))  // Bug: leaks password in response
      } else {
        res.writeHead(401)
        res.end("Unauthorized")
      }
    })
  }

  if (url.pathname === "/user" && req.method === "GET") {
    const id = url.searchParams.get("id")
    if (!id) {
      res.writeHead(400)
      res.end("Missing id")
      return
    }
    const user = getUserById(id)
    res.writeHead(200, { "Content-Type": "application/json" })
    res.end(JSON.stringify(user))  // Bug: leaks password, no null check
  }

  if (url.pathname === "/admin/create" && req.method === "POST") {
    let body = ""
    req.on("data", chunk => body += chunk)
    req.on("end", () => {
      const { email, password } = JSON.parse(body)
      const user = createUser(email, password)
      user.role = "admin"  // Bug: any user can create admin accounts
      res.writeHead(201)
      res.end(JSON.stringify(user))
    })
  }
})

server.listen(3000)
`

const PACKAGE_JSON = `{
  "name": "buggy-app",
  "version": "0.1.0",
  "type": "module"
}
`

// --- Test helpers ---

function log(msg: string) {
  console.log(`  ${msg}`)
}

function assert(condition: boolean, msg: string) {
  if (!condition) throw new Error(`ASSERTION FAILED: ${msg}`)
}

function setupTestRepo() {
  // Create temp directory and init git repo
  rmSync(TEST_DIR, { recursive: true, force: true })
  mkdirSync(TEST_DIR, { recursive: true })

  const run = (cmd: string) =>
    execSync(cmd, { cwd: TEST_DIR, encoding: "utf-8", stdio: "pipe" })

  run("git init")
  run("git config user.email test@test.com")
  run("git config user.name Test")

  // Clean initial commit with stub files
  writeFileSync(resolve(TEST_DIR, "package.json"), PACKAGE_JSON)
  mkdirSync(resolve(TEST_DIR, "src"), { recursive: true })
  writeFileSync(resolve(TEST_DIR, "src/auth.ts"), "// TODO: implement auth\n")
  writeFileSync(resolve(TEST_DIR, "src/api.ts"), "// TODO: implement API\n")
  run("git add .")
  run('git commit -m "initial project setup"')

  // Overwrite with buggy code as uncommitted modifications
  // git diff will show these as changes to tracked files
  writeFileSync(resolve(TEST_DIR, "src/auth.ts"), BUGGY_AUTH_TS)
  writeFileSync(resolve(TEST_DIR, "src/api.ts"), BUGGY_API_TS)
}

function cleanupTestRepo() {
  process.chdir(ORIGINAL_CWD)
  rmSync(TEST_DIR, { recursive: true, force: true })
}

// --- Main ---

async function main() {
  if (!process.env.OPENAI_API_KEY) {
    console.log("SKIP: OPENAI_API_KEY not set. Set it to run e2e tests.")
    process.exit(0)
  }

  console.log("=== E2E Integration Test ===\n")

  // Step 1: Setup
  log("Setting up test repo with intentionally buggy code...")
  setupTestRepo()
  process.chdir(TEST_DIR)
  log("Done. Test repo at: " + TEST_DIR)

  // Step 2: Run agent
  console.log("\nRunning codereview-agent...\n")

  let reviewOutput = ""
  const { agent } = createCodeReviewAgent({
    model: process.env.OPENAI_MODEL ?? "gpt-4o",
    apiKey: process.env.OPENAI_API_KEY,
    baseURL: process.env.OPENAI_BASE_URL,
    onEvent: (event) => {
      switch (event.type) {
        case "text":
          reviewOutput += event.text
          process.stdout.write(event.text)
          break
        case "tool_call":
          console.log(`\n[Tool] ${event.name}(${JSON.stringify(event.args)})`)
          break
      }
    },
  })

  const result = await agent.run("帮我 review 当前的改动")

  console.log("\n\n--- Validation ---\n")

  // Step 3: Validate output structure
  let passed = 0
  let failed = 0

  function test(name: string, check: boolean) {
    if (check) {
      log(`✓ ${name}`)
      passed++
    } else {
      log(`✗ ${name}`)
      failed++
    }
  }

  // Check agent completed successfully
  test("agent completed (not stuck in loop)", result.steps > 0 && result.steps < 50)
  test("agent used tools", result.steps >= 2)

  // Check output contains review structure
  test("output contains 'Review Summary' or similar header",
    /review\s*summary|审查总结|code\s*review/i.test(reviewOutput))
  test("output references file paths",
    /auth\.ts|api\.ts/i.test(reviewOutput))

  // Check that LLM identified real issues
  const lowerOutput = reviewOutput.toLowerCase()

  // Critical security issues that MUST be caught
  test("caught: plaintext password storage",
    /plaintext|明文|plain\s*text|password.*stor|密码.*存储/i.test(reviewOutput))
  test("caught: password leak in API response",
    /leak|泄露|expos|返回.*password|response.*password/i.test(reviewOutput))
  test("caught: missing null check or non-null assertion",
    /null|non-null|空值|!\s*assertion|getUserById.*crash|找不到/i.test(reviewOutput))

  // Check severity labels are present
  const hasCritical = /critical|严重|关键/i.test(reviewOutput)
  const hasWarning = /warning|警告/i.test(reviewOutput)
  const hasSuggestion = /suggestion|建议/i.test(reviewOutput)
  test("output uses severity labels (at least one)", hasCritical || hasWarning || hasSuggestion)

  // Check output has actionable suggestions
  test("output contains fix suggestions",
    /fix|修复|suggest|建议|should|应该|hash|bcrypt|argon/i.test(reviewOutput))

  // Summary
  console.log(`\n=== Results: ${passed} passed, ${failed} failed ===`)

  // Cleanup
  cleanupTestRepo()

  if (failed > 0) process.exit(1)
}

main().catch((err) => {
  cleanupTestRepo()
  console.error(err)
  process.exit(1)
})
