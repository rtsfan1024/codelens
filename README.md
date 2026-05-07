# CodeLens

> LLM 驱动的代码审查助手 — 自动分析代码变更，发现 bug、安全问题和代码质量问题。

[![Node.js](https://img.shields.io/badge/Node.js-%3E%3D%2022-339933?logo=node.js&logoColor=white)](https://nodejs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7+-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![License](https://img.shields.io/badge/License-Apache%202.0-blue.svg)](https://opensource.org/licenses/Apache-2.0)

CodeLens 是一个独立的代码审查工具，基于自研 [simple-agent](../simple-agent) SDK 构建，参考 [opencode](https://github.com/opencode-ai/opencode) 的核心 System Prompt 设计理念，针对 code review 场景进行了深度优化。在目标项目的 git 仓库目录下运行，即可自动分析代码变更并输出结构化的审查报告。

## 特性

- **Prompt-Driven 架构** — 所有审查逻辑、工作流、输出格式定义在 `prompts/system.md` 中，迭代行为无需改代码
- **安全优先** — 内置工具全部采用命令白名单、路径遍历防护、输出截断（50K 字符）
- **双平台 PR 支持** — 同时支持 GitHub（`gh` CLI）和 Gitee（REST API），自动检测托管平台
- **流式输出** — 实时逐 token 输出审查结果，网络异常时自动回退到非流式模式
- **自定义工具 & MCP** — 基于 simple-agent SDK 的 `Tool` 接口和 MCP 协议，轻松扩展能力
- **跨平台兼容** — Windows / Linux / macOS 均可运行

## 架构

```mermaid
flowchart TD
    CLI["CLI (cli.ts)"] -->|"stream(request)"| Agent["Agent Loop<br/>(simple-agent)"]
    Agent -->|"chat(messages + tools)"| LLM["LLM<br/>(GPT-4o / DeepSeek / Ollama)"]
    LLM -->|"tool_call"| Agent
    Agent -->|"execute"| Tools["内置工具"]
    Tools --> T1["read_file"]
    Tools --> T2["write_file"]
    Tools --> T3["git"]
    Tools --> T4["gh (GitHub)"]
    Tools --> T5["gitee (Gitee)"]
    T3 -->|"diff / log / show"| Git["Git Repository"]
    T4 -->|"pr view / pr diff"| GH["GitHub API"]
    T5 -->|"REST API"| Gitee["Gitee API"]
    Agent -->|"text / tool_call / tool_result"| Output["输出审查报告"]
    LLM -->|"继续分析或结束"| Agent
```

## 工作流程

```mermaid
sequenceDiagram
    actor User as 用户
    participant CLI as CLI
    participant Agent as Agent Loop
    participant LLM as LLM
    participant Tool as Tools (git/gh/gitee)
    participant Repo as Git Repo / API

    User->>CLI: codereview "帮我 review 当前的改动"
    CLI->>Agent: agent.stream(request)
    Agent->>LLM: chat(systemPrompt + userMessage + toolDefs)

    loop Agent 循环
        LLM-->>Agent: tool_call: git diff
        Agent->>Tool: execute(git diff)
        Tool->>Repo: execFileSync("git", ["diff"])
        Repo-->>Tool: diff 内容
        Tool-->>Agent: { output: diff }
        Agent->>LLM: tool_result(diff)

        LLM-->>Agent: tool_call: read_file
        Agent->>Tool: execute(read_file)
        Tool-->>Agent: { output: 文件内容 }
        Agent->>LLM: tool_result(文件内容)

        LLM-->>Agent: text: 审查报告 (流式输出)
    end

    Agent-->>CLI: stream events
    CLI-->>User: 输出结构化审查报告
```

## 快速开始

### 1. 安装

```bash
cd w6/codelens
pnpm install
pnpm build

# 全局链接，之后可在任意目录使用
pnpm link --global
```

### 2. 设置 API Key

```bash
# Bash / Zsh（加入 ~/.bashrc 或 ~/.zshrc）
export OPENAI_API_KEY="sk-your-key-here"

# PowerShell（加入 $PROFILE）
$env:OPENAI_API_KEY = "sk-your-key-here"
```

### 3. 运行

```bash
# 进入你要 review 的项目
cd /path/to/your-project

# 运行
codereview "帮我 review 当前的改动"
```

## 使用场景

| 场景 | 命令 | 说明 |
|------|------|------|
| Review 未提交的改动 | `codereview "帮我 review 当前的改动"` | `git diff` + `git diff --cached`，最常用 |
| Review 分支新代码 | `codereview "帮我 review 当前 branch 相对于 main 的新代码"` | `git diff main...HEAD` |
| Review 特定 commit | `codereview "review commit abc123 的代码"` | `git show <hash>` |
| Review Pull Request | `codereview "帮我 review pull request 42"` | 自动检测平台，调用 gh/gitee |
| Review 特定目录 | `codereview "review src/auth/ 目录下的改动"` | `git diff -- <path>` |
| 默认（不带参数） | `codereview` | 等同于 "帮我 review 当前的改动" |

如果不方便全局链接，也可以直接指定路径：

```bash
npx tsx /path/to/w6/codelens/src/cli.ts "帮我 review 当前的改动"
```

## 平台支持（Pull Request）

CodeLens 自动检测仓库托管平台，选择正确的工具：

```mermaid
flowchart LR
    Input["PR Review 请求"] --> Detect["检测 remote URL"]
    Detect -->|"gitee.com"| Gitee["gitee 工具<br/>REST API"]
    Detect -->|"github.com"| GH["gh 工具<br/>GitHub CLI"]
    Detect -->|"其他"| Error["提示仅支持<br/>GitHub 和 Gitee"]
    Gitee --> Result["审查报告"]
    GH --> Result
```

### GitHub

需要安装并登录 [GitHub CLI](https://cli.github.com)：

```bash
# 安装
winget install GitHub.cli   # Windows
brew install gh              # macOS

# 登录
gh auth login
```

### Gitee

需要设置 `GITEE_TOKEN` 环境变量（[创建 Token](https://gitee.com/profile/personal_access_tokens)）：

```bash
# Bash / Zsh
export GITEE_TOKEN="your-gitee-token"

# PowerShell
$env:GITEE_TOKEN = "your-gitee-token"
```

## 内置工具

CodeLens 提供 5 个内置工具，全部具有安全防护：

| 工具 | 用途 | 安全措施 |
|------|------|----------|
| `read_file` | 读取仓库文件，理解代码上下文 | 路径遍历防护，禁止绝对路径 |
| `write_file` | 写入审查报告文件 | 同上 |
| `git` | 执行 git 命令获取 diff、log、blame 等 | 命令白名单，禁止 `--exec`/`-c`/`!` |
| `gh` | 与 GitHub PR 交互 | 命令白名单（只读操作） |
| `gitee` | 与 Gitee PR 交互（REST API） | 命令白名单，Token 从环境变量读取 |

**git 工具白名单**：`diff`、`log`、`show`、`status`、`blame`、`branch`、`rev-parse`、`ls-files`、`remote`

**gh 工具白名单**：`pr view`、`pr diff`、`pr list`、`pr checks`、`pr status`、`issue view`、`issue list`

**gitee 工具白名单**：`pr view`、`pr diff`、`pr list`、`pr comments`

## 自定义工具与 MCP

CodeLens 基于 simple-agent SDK 构建，支持两种扩展方式：

### 自定义工具

通过 `Tool` 接口注册自定义工具：

```typescript
import { createCodeReviewAgent } from "codelens"

const { agent } = createCodeReviewAgent()

agent.addTool({
  name: "my_tool",
  description: "自定义工具描述",
  parameters: { type: "object", properties: { input: { type: "string" } } },
  execute: async (args) => ({ output: "result" }),
})
```

### MCP (Model Context Protocol)

simple-agent SDK 内置 MCP 支持（`stdio` 和 `sse` 传输），可通过 `createAgent()` 工厂连接 MCP 服务器：

```typescript
import { createAgent } from "simple-agent"

const { agent } = createAgent({
  model: "gpt-4o",
  mcpServers: [{ name: "my-server", transport: "stdio", command: "node", args: ["server.js"] }],
})
```

## 配置

### 环境变量

| 变量 | 说明 | 默认值 |
|------|------|--------|
| `OPENAI_API_KEY` | OpenAI API Key（必需） | — |
| `OPENAI_BASE_URL` | API Base URL（兼容 OpenAI 格式的第三方服务） | `https://api.openai.com/v1` |
| `OPENAI_MODEL` | 使用的模型 | `gpt-4o` |
| `GITEE_TOKEN` | Gitee 个人访问令牌（review Gitee PR 时需要） | — |

### 支持的模型

任何兼容 OpenAI API 格式的模型均可使用：

```bash
# GPT-4o（默认）
codereview "review 当前改动"

# 更便宜的模型
OPENAI_MODEL=gpt-4o-mini codereview "review 当前改动"

# DeepSeek
OPENAI_API_KEY=your-key \
OPENAI_BASE_URL=https://api.deepseek.com/v1 \
OPENAI_MODEL=deepseek-chat \
  codereview "review 当前改动"

# 本地 Ollama
OPENAI_API_KEY=ollama \
OPENAI_BASE_URL=http://localhost:11434/v1 \
OPENAI_MODEL=codellama \
  codereview "review 当前改动"
```

### 编程接口

```typescript
import { createCodeReviewAgent } from "codelens"

const { agent } = createCodeReviewAgent({
  model: "gpt-4o",
  apiKey: process.env.OPENAI_API_KEY,
  maxSteps: 50,       // 最大工具调用轮数
  maxTokens: 4096,    // LLM 最大输出 token
  timeout: 300_000,   // API 请求超时（ms）
  onEvent: (event) => {
    if (event.type === "text") process.stdout.write(event.text)
  },
})

const result = await agent.run("帮我 review 当前的改动")
console.log(`Steps: ${result.steps}, Tokens: ${result.usage.inputTokens + result.usage.outputTokens}`)
```

## 输出格式

CodeLens 输出结构化的中文审查报告：

```markdown
## 审查总结

审查了 3 个文件，共 127 行变更。
发现 2 个问题：1 个严重，1 个警告。

---

### 严重问题

**`src/auth/handler.ts:47`** — 空引用风险

当 `user` 为 `null` 时，第 47 行访问 `user.name` 会抛出异常。
在未登录场景下，`getUser()` 返回 `null`，导致崩溃。

**建议修复**：
` ` `typescript
const name = user?.name ?? "anonymous"
` ` `

---

### 警告

**`src/utils/format.ts:89`** — 缺少错误处理

`JSON.parse()` 未包裹 try-catch，非法输入会导致未捕获异常。

---

### 建议

**`src/api/routes.ts:12`** — 可复用已有工具函数

项目中已有 `validateInput()` 函数，此处可直接复用。
```

**严重程度分级**：

- **严重 (Critical)** — 必须修复（崩溃、数据丢失、安全漏洞）
- **警告 (Warning)** — 应该修复（错误处理、类型安全）
- **建议 (Suggestion)** — 可选改进（可读性、复用）

## 架构设计

### Prompt-Driven 理念

CodeLens 的核心设计理念是 **Prompt-Driven Architecture**：

- 所有审查逻辑（工作流、判断标准、输出格式）定义在 `prompts/system.md` 中
- TypeScript 代码仅提供工具实现、安全防护和入口
- 迭代审查行为只需修改 prompt，无需改代码

这种设计使得 CodeLens 可以快速适应不同的审查风格和项目需求。

### 与 simple-agent 的关系

```mermaid
flowchart TB
    subgraph simple-agent["simple-agent SDK"]
        Agent["Agent 类<br/>run() / stream()"]
        LLM["LLMClient<br/>OpenAI 兼容"]
        MCP["MCPClient<br/>stdio / sse"]
        Types["Tool / AgentEvent<br/>类型定义"]
    end

    subgraph codelens["CodeLens"]
        Factory["createCodeReviewAgent()"]
        Tools["5 个内置工具<br/>安全防护"]
        Prompt["prompts/system.md<br/>审查逻辑"]
        CLI["CLI 入口<br/>流式 + 回退"]
    end

    Factory --> Agent
    Tools --> Agent
    Prompt --> Agent
    CLI --> Factory
    Agent --> LLM
```

CodeLens 使用 simple-agent 的 `Agent` 类（而非 `createAgent()` 工厂），以支持 `onEvent` 回调实现流式输出。

## 输出规范

- **stdout** — 审查报告正文（可管道重定向）
- **stderr** — 进度信息（工具调用、步骤统计）
- **输出截断** — 所有工具输出限制 50K 字符，防止 token 爆炸
- **流式优先** — 默认流式输出，连接异常时自动回退到非流式模式

## CI/CD 集成

### GitHub Actions

```yaml
name: Code Review
on:
  pull_request:
    types: [opened, synchronize]

jobs:
  review:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      - run: cd w6/codelens && pnpm install && pnpm build
      - run: npx tsx w6/codelens/src/cli.ts "review PR ${{ github.event.pull_request.number }}"
        env:
          OPENAI_API_KEY: ${{ secrets.OPENAI_API_KEY }}
```

## 开发

```bash
pnpm build          # TypeScript 编译
pnpm typecheck      # 类型检查（不输出文件）
pnpm clean          # 清理 dist/

npx tsx examples/test-tools.ts     # 工具单元测试 (16)
npx tsx examples/test-scenarios.ts # 场景集成测试 (10)
npx tsx examples/test-e2e.ts       # 端到端测试（需要 OPENAI_API_KEY）
```

## 常见问题

**Q: 一定要在目标项目目录下运行吗？**
A: 是的。工具以 `process.cwd()` 为根目录，`cd` 到目标项目后再运行。

**Q: Agent 说 "No changes found" 怎么办？**
A: 确认你在正确的目录，且有未提交的改动。运行 `git status` 检查。

**Q: 可以 review 非 git 项目吗？**
A: 不可以。CodeLens 依赖 git 获取变更信息。

**Q: Agent 会修改我的代码吗？**
A: 不会。`read_file` 只读，`git`、`gh`、`gitee` 只允许只读操作，`write_file` 只用于输出报告。

**Q: API 调用大概花多少 token？**
A: 取决于 diff 大小。小改动（<100 行）约 5K-10K tokens，大改动可能 50K+。

**Q: 输出太长被截断了？**
A: 正常现象。所有工具输出有 50K 字符限制，防止 token 超限。

## 依赖

- [simple-agent](../simple-agent) — 自研 Agent SDK（OpenAI 兼容，内置 MCP 支持）
- TypeScript 5.7+, Node.js 22+

## License

Apache 2.0
