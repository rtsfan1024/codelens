import { execFileSync } from "node:child_process"
import type { Tool } from "simple-agent"

// Read-only git subcommands
const ALLOWED_GIT_COMMANDS = [
  "diff",
  "log",
  "show",
  "status",
  "blame",
  "branch",
  "rev-parse",
  "ls-files",
  "remote",
]

// Dangerous arguments that could break out of read-only mode
const FORBIDDEN_ARGS = ["--exec", "-c", "!"]

export const gitTool: Tool = {
  name: "git",
  description: `Execute git commands to analyze code changes. Common operations:

DIFF OPERATIONS:
- Unstaged changes: git diff
- Staged changes: git diff --cached
- Branch comparison: git diff <base>...HEAD
- Specific commit: git show <commit>
- Commit range: git diff <from>..<to>
- Single file diff: git diff <path>

HISTORY OPERATIONS:
- Recent commits: git log --oneline -n 10
- File history: git log --oneline <path>
- Blame (line authors): git blame <path>
- Show commit details: git show <commit>

STATUS OPERATIONS:
- Working tree status: git status
- List changed files: git diff --name-only
- List staged files: git diff --cached --name-only`,
  parameters: {
    type: "object",
    properties: {
      command: {
        type: "string",
        description:
          "The git command to execute (without 'git' prefix), e.g., 'diff --cached', 'log --oneline -5', 'show abc123'",
      },
    },
    required: ["command"],
  },
  execute: async (args: unknown) => {
    const { command } = args as { command: string }

    // Safety: validate subcommand against whitelist
    const parts = command.trim().split(/\s+/)
    const subCommand = parts[0]

    if (!subCommand || !ALLOWED_GIT_COMMANDS.includes(subCommand)) {
      return {
        output: "",
        error: `Git command '${subCommand}' is not allowed. Allowed commands: ${ALLOWED_GIT_COMMANDS.join(", ")}`,
      }
    }

    // Safety: check for forbidden arguments
    for (const arg of parts) {
      if (FORBIDDEN_ARGS.some((f) => arg.startsWith(f))) {
        return {
          output: "",
          error: `Argument '${arg}' is not allowed for security reasons`,
        }
      }
    }

    try {
      const args = parts.slice(1)
      const output = execFileSync("git", [subCommand!, ...args], {
        encoding: "utf-8",
        maxBuffer: 10 * 1024 * 1024, // 10MB
        timeout: 30_000, // 30 seconds
      })

      // Truncate overly long output to prevent token explosion
      const maxLength = 50_000
      if (output.length > maxLength) {
        return {
          output:
            output.slice(0, maxLength) +
            `\n\n[Output truncated. Total length: ${output.length} chars]`,
        }
      }

      return { output }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error)
      return { output: "", error: message }
    }
  },
}
