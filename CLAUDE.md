# CodeLens

LLM-powered code review agent built on the `simple-agent` SDK. 用于 review **其他项目**的代码。

## Architecture

All business logic lives in `prompts/system.md` (System Prompt). The agent code only provides:
- Five secure tools: `read_file`, `write_file`, `git`, `gh`, `gitee`
- Security: command whitelisting, path traversal protection
- Entry point: `createCodeReviewAgent()` factory function / `src/cli.ts` CLI

Tools use `process.cwd()` at call time, so running from any directory reviews that directory's code.

## Usage

```bash
# 在目标项目目录下运行
cd /path/to/your-project
codereview "帮我 review 当前的改动"
```

## Commands

```bash
pnpm build          # TypeScript compilation
pnpm typecheck      # Type check without emit
npx tsx examples/test-tools.ts     # Tool unit tests (16)
npx tsx examples/test-scenarios.ts # Scenario integration tests (10)
npx tsx examples/test-e2e.ts       # E2E test (needs OPENAI_API_KEY)
```

## Key Files

- `src/agent.ts` — Factory function, loads system prompt, wires tools
- `src/cli.ts` — CLI entry point (`codereview` command)
- `src/tools/` — Five tool implementations with security checks
- `prompts/system.md` — LLM behavior guide (all review logic lives here)
- `README.md` — User-facing documentation

## Dependencies

- `simple-agent` — Core agent SDK (local file dependency at `../simple-agent`)
- TypeScript 5.7+, Node.js 22+
