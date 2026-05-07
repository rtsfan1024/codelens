import { readFileSync, existsSync } from "node:fs"
import { resolve, relative, isAbsolute } from "node:path"
import type { Tool } from "simple-agent"

export const readFileTool: Tool = {
  name: "read_file",
  description:
    "Read the contents of a file in the repository. Use this to understand the full context of code changes.",
  parameters: {
    type: "object",
    properties: {
      path: {
        type: "string",
        description:
          "The relative path to the file from the repository root, e.g., 'src/utils/auth.ts'",
      },
      start_line: {
        type: "number",
        description: "Optional: Start line number (1-indexed) for partial reads",
      },
      end_line: {
        type: "number",
        description: "Optional: End line number (1-indexed) for partial reads",
      },
    },
    required: ["path"],
  },
  execute: async (args: unknown) => {
    const { path, start_line, end_line } = args as {
      path: string
      start_line?: number
      end_line?: number
    }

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
        error: "Cannot read files outside the repository",
      }
    }

    if (!existsSync(fullPath)) {
      return {
        output: "",
        error: `File not found: ${path}`,
      }
    }

    try {
      let content = readFileSync(fullPath, "utf-8")

      // Slice to requested line range
      if (start_line !== undefined || end_line !== undefined) {
        const lines = content.split("\n")
        const start = (start_line ?? 1) - 1
        const end = end_line ?? lines.length
        content = lines.slice(start, end).join("\n")
      }

      // Add line numbers for easy reference
      const lines = content.split("\n")
      const lineOffset = (start_line ?? 1) - 1
      const numberedContent = lines
        .map((line, i) => `${String(i + 1 + lineOffset).padStart(4)} │ ${line}`)
        .join("\n")

      return { output: numberedContent }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error)
      return { output: "", error: message }
    }
  },
}
