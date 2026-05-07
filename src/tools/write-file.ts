import { writeFileSync, mkdirSync } from "node:fs"
import { resolve, dirname, relative, isAbsolute } from "node:path"
import type { Tool } from "simple-agent"

export const writeFileTool: Tool = {
  name: "write_file",
  description:
    "Write content to a file. Use this to save review reports or summaries.",
  parameters: {
    type: "object",
    properties: {
      path: {
        type: "string",
        description:
          "The relative path where to write the file, e.g., 'review-report.md'",
      },
      content: {
        type: "string",
        description: "The content to write to the file",
      },
    },
    required: ["path", "content"],
  },
  execute: async (args: unknown) => {
    const { path, content } = args as { path: string; content: string }

    // Security: reject absolute paths and path traversal
    if (isAbsolute(path) || path.includes("..")) {
      return {
        output: "",
        error: "Absolute paths and path traversal (..) are not allowed",
      }
    }

    const cwd = process.cwd()
    const fullPath = resolve(cwd, path)
    const relativePath = relative(cwd, fullPath)

    // Security: ensure file is within working directory
    if (relativePath.startsWith("..")) {
      return {
        output: "",
        error: "Cannot write files outside the repository",
      }
    }

    try {
      mkdirSync(dirname(fullPath), { recursive: true })
      writeFileSync(fullPath, content, "utf-8")

      return {
        output: `Successfully wrote ${content.length} characters to ${path}`,
      }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error)
      return { output: "", error: message }
    }
  },
}
