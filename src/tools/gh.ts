import { execFileSync } from "node:child_process"
import type { Tool } from "simple-agent"

// Read-only gh command prefixes
const ALLOWED_GH_COMMANDS = [
  "pr view",
  "pr diff",
  "pr list",
  "pr checks",
  "pr status",
  "issue view",
  "issue list",
]

export const ghTool: Tool = {
  name: "gh",
  description: `Execute GitHub CLI (gh) commands to interact with Pull Requests. Common operations:

PR VIEWING:
- View PR details: gh pr view <number>
- View PR diff: gh pr diff <number>
- List PR files: gh pr diff <number> --name-only
- View PR comments: gh pr view <number> --comments
- View PR checks: gh pr checks <number>

PR LISTING:
- List open PRs: gh pr list
- List my PRs: gh pr list --author @me
- Search PRs: gh pr list --search "keyword"`,
  parameters: {
    type: "object",
    properties: {
      command: {
        type: "string",
        description:
          "The gh command to execute (without 'gh' prefix), e.g., 'pr view 123', 'pr diff 456'",
      },
    },
    required: ["command"],
  },
  execute: async (args: unknown) => {
    const { command } = args as { command: string }

    // Safety: only allow read-only commands from whitelist
    const isAllowed = ALLOWED_GH_COMMANDS.some((allowed) =>
      command.trim().startsWith(allowed),
    )

    if (!isAllowed) {
      return {
        output: "",
        error: `GH command is not allowed. Allowed patterns: ${ALLOWED_GH_COMMANDS.join(", ")}`,
      }
    }

    try {
      const parts = command.trim().split(/\s+/)
      const subCommand = parts[0]
      const cmdArgs = parts.slice(1)
      const output = execFileSync("gh", [subCommand!, ...cmdArgs], {
        encoding: "utf-8",
        maxBuffer: 10 * 1024 * 1024, // 10MB
        timeout: 60_000, // 60 seconds for network operations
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
