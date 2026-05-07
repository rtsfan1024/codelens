import { execFileSync } from "node:child_process"
import type { Tool } from "simple-agent"

const GITEE_API_BASE = "https://gitee.com/api/v5"

// Read-only Gitee command prefixes
const ALLOWED_GITEE_COMMANDS = [
  "pr view",
  "pr diff",
  "pr list",
  "pr comments",
]

function getOwnerRepo(): { owner: string; repo: string } {
  const url = execFileSync("git", ["remote", "get-url", "origin"], {
    encoding: "utf-8",
    timeout: 5_000,
  }).trim()

  // https://gitee.com/owner/repo.git
  // https://gitee.com/owner/repo
  // git@gitee.com:owner/repo.git
  const match = url.match(/gitee\.com[:/]([^/]+)\/([^/.]+)/)
  if (!match) {
    throw new Error(`Not a Gitee remote: ${url}`)
  }
  return { owner: match[1]!, repo: match[2]! }
}

async function giteeFetch(path: string): Promise<unknown> {
  const token = process.env.GITEE_TOKEN
  if (!token) {
    throw new Error(
      "GITEE_TOKEN environment variable is not set. Get one at https://gitee.com/profile/personal_access_tokens",
    )
  }

  const separator = path.includes("?") ? "&" : "?"
  const url = `${GITEE_API_BASE}${path}${separator}access_token=${token}`

  const resp = await fetch(url, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(30_000),
  })

  if (!resp.ok) {
    const body = await resp.text().catch(() => "")
    throw new Error(`Gitee API ${resp.status}: ${body.slice(0, 500)}`)
  }

  return resp.json()
}

function formatPrView(data: Record<string, unknown>): string {
  const base = data.base as Record<string, unknown> | undefined
  const head = data.head as Record<string, unknown> | undefined
  return [
    `#${data.number} ${data.title}`,
    `State: ${data.state} | Author: ${(data.user as Record<string, unknown>)?.login ?? "unknown"}`,
    `Base: ${base?.ref ?? "?"} ← Head: ${head?.ref ?? "?"}`,
    `URL: ${data.html_url}`,
    "",
    data.body ?? "(no description)",
  ].join("\n")
}

function formatPatch(patch: unknown): string {
  if (typeof patch === "string") return patch
  if (typeof patch === "object" && patch !== null) {
    // Gitee may return patch as an object with diff content
    const p = patch as Record<string, unknown>
    if (typeof p.patch === "string") return p.patch
    // Fallback: serialize the object
    return JSON.stringify(patch, null, 2)
  }
  return String(patch)
}

function formatPrFiles(files: Record<string, unknown>[]): string {
  if (files.length === 0) return "No changed files."

  const parts: string[] = []
  for (const f of files) {
    parts.push(`--- ${f.filename} (${f.status}, +${f.additions}/-${f.deletions})`)
    if (f.patch) {
      parts.push(formatPatch(f.patch))
    }
    parts.push("")
  }
  return parts.join("\n")
}

function formatPrList(prs: Record<string, unknown>[]): string {
  if (prs.length === 0) return "No open pull requests."
  return prs
    .map(
      (pr) =>
        `#${pr.number} ${pr.title} [${pr.state}] by ${(pr.user as Record<string, unknown>)?.login ?? "?"}`,
    )
    .join("\n")
}

function formatPrComments(comments: Record<string, unknown>[]): string {
  if (comments.length === 0) return "No review comments."
  return comments
    .map(
      (c) =>
        `@${(c.user as Record<string, unknown>)?.login ?? "?"} on ${c.path ?? "?"}:${c.position ?? "?"}\n${c.body}`,
    )
    .join("\n\n")
}

export const giteeTool: Tool = {
  name: "gitee",
  description: `Interact with Gitee Pull Requests via REST API. Use this instead of 'gh' when the repository is hosted on Gitee.

PR VIEWING:
- View PR details: pr view <number>
- Get PR diff (changed files): pr diff <number>
- View PR comments: pr comments <number>

PR LISTING:
- List open PRs: pr list`,
  parameters: {
    type: "object",
    properties: {
      command: {
        type: "string",
        description:
          "The Gitee PR command to execute, e.g., 'pr view 123', 'pr diff 456'",
      },
    },
    required: ["command"],
  },
  execute: async (args: unknown) => {
    const { command } = args as { command: string }

    const isAllowed = ALLOWED_GITEE_COMMANDS.some((allowed) =>
      command.trim().startsWith(allowed),
    )

    if (!isAllowed) {
      return {
        output: "",
        error: `Gitee command is not allowed. Allowed patterns: ${ALLOWED_GITEE_COMMANDS.join(", ")}`,
      }
    }

    try {
      const parts = command.trim().split(/\s+/)
      const action = parts[0] // "pr"
      const subAction = parts[1] // "view", "diff", "list", "comments"
      const number = parts[2] // PR number (optional)

      const { owner, repo } = getOwnerRepo()
      const base = `/repos/${owner}/${repo}/pulls`

      let rawOutput: string

      if (action === "pr" && subAction === "view" && number) {
        const data = (await giteeFetch(`${base}/${number}`)) as Record<string, unknown>
        rawOutput = formatPrView(data)
      } else if (action === "pr" && subAction === "diff" && number) {
        const files = (await giteeFetch(`${base}/${number}/files?per_page=100`)) as Record<
          string,
          unknown
        >[]
        rawOutput = formatPrFiles(files)
      } else if (action === "pr" && subAction === "list") {
        const prs = (await giteeFetch(`${base}?state=open&per_page=20`)) as Record<
          string,
          unknown
        >[]
        rawOutput = formatPrList(prs)
      } else if (action === "pr" && subAction === "comments" && number) {
        const comments = (await giteeFetch(`${base}/${number}/comments?per_page=100`)) as Record<
          string,
          unknown
        >[]
        rawOutput = formatPrComments(comments)
      } else {
        return {
          output: "",
          error: `Unknown Gitee command: ${command}`,
        }
      }

      // Truncate overly long output to prevent token explosion
      const maxLength = 50_000
      if (rawOutput.length > maxLength) {
        return {
          output:
            rawOutput.slice(0, maxLength) +
            `\n\n[Output truncated. Total length: ${rawOutput.length} chars]`,
        }
      }

      return { output: rawOutput }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error)
      return { output: "", error: message }
    }
  },
}
