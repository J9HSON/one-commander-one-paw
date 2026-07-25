# Agent Webhook Gateway

该服务实现持久化输入网关、任务绑定和输出投递器。`product` 模式中的 Pi session
没有 MCP 或 coding tools，只把自然语言编译为
`{"kind":"go_to_place","destination":"..."}` 或严格 `{"kind":"follow_person"}`。
地点任务由 Gateway 生成稳定 task ID，持久化 `instruction_id -> task_id`，经
`dimos-mcp-wrapper` 单次提交并监听终态；跟随请求直接启动 DimOS 官方
`follow_person` 后台技能，不伪装成 canonical task。
`validation` 模式保留不依赖模型 API 的确定性 Stage 1 Agent。product Pi session
显式使用可配置的 OpenAI-compatible provider；当前默认是 SiliconFlow
`zai-org/GLM-5.2`，不再继承用户 Pi 的当前模型。回复接收端只收到完整终态文本。

```mermaid
flowchart LR
    I["输入端"] -->|"POST /v1/instructions"| G["Agent Webhook Gateway"]
    G --> Q["SQLite inbox/outbox"]
    Q --> A["Pi 参数编译器<br/>无工具"]
    A --> T["Gateway TaskSpec + task binding"]
    T --> W["dimos-mcp-wrapper :9991/mcp"]
    G -->|"agent.reply.completed"| R["回复接收端"]
```

## 安装

需要 Node.js 22.19 或更高版本。先确保 `dimos-dog-mcp` 和 `dimos-mcp-wrapper` 已按仓库根目录 `USAGE.md` 启动。

```powershell
Set-Location "C:/absolute/path/to/pi-hackason/components/agent-framework/agent-webhook-gateway"
npm ci --ignore-scripts
npm run build
```

服务使用 Pi Coding Agent 的既有模型与认证配置，默认读取 `~/.pi/agent`。部署前应先用 Pi 完成模型和认证配置。

## 配置与启动

复制模板并填写部署值：

```powershell
Copy-Item ".env.example" ".env"
notepad ".env"
npm run build
npm run start
```

`.env` 会被 Git 忽略。至少设置 `AGENT_WEBHOOK_REPLY_URL`；远程联调时还应将 `AGENT_WEBHOOK_MCP_URL` 指向远程 `dimos-mcp-wrapper` 的 `:9991/mcp`，不要直接连接 `dimos-dog-mcp`。`npm run start:dev` 使用同一 `.env` 直接运行 TypeScript 入口，适合本地调试。

默认输入端点为：

```text
POST http://127.0.0.1:8080/v1/instructions
```

| 环境变量 | 默认值 | 说明 |
| --- | --- | --- |
| `AGENT_WEBHOOK_REPLY_URL` | 无 | 回复接收端的部署级 HTTP(S) 回调 URL，必填。 |
| `AGENT_WEBHOOK_HOST` | `127.0.0.1` | 输入网关监听地址。 |
| `AGENT_WEBHOOK_PORT` | `8080` | 输入网关监听端口。 |
| `AGENT_WEBHOOK_DATABASE_PATH` | `<cwd>/data/agent-webhook.sqlite` | 持久化 inbox/outbox 的 SQLite 文件。 |
| `AGENT_WEBHOOK_MCP_URL` | `http://127.0.0.1:9991/mcp` | `dimos-mcp-wrapper` 的 HTTP MCP URL。 |
| `AGENT_WEBHOOK_MCP_TIMEOUT_MS` | `120000` | 单次 MCP 请求超时；`start_task` 不会自动重试。 |
| `AGENT_WEBHOOK_TASK_POLL_INTERVAL_MS` | `500` | `get_task_status` 轮询间隔。 |
| `AGENT_WEBHOOK_TASK_TIMEOUT_MS` | `330000` | 等待任务终态的总时限。 |
| `AGENT_WEBHOOK_REPLY_TIMEOUT_MS` | `10000` | 单次回复回调超时。 |
| `AGENT_WEBHOOK_RETRY_BASE_MS` | `1000` | 回复回调失败后的重投等待时间。 |
| `AGENT_WEBHOOK_RETRY_MAX_MS` | `60000` | 回复重投等待时间的上限。 |
| `AGENT_WEBHOOK_AGENT_CWD` | 当前目录 | 固定 Agent 会话的工作目录。 |
| `AGENT_WEBHOOK_AGENT_DIR` | `~/.pi/agent` | Pi 模型、认证和设置目录。 |
| `AGENT_WEBHOOK_SESSION_DIR` | `<cwd>/data/agent-session` | 固定 Agent 会话的持久化目录。 |
| `AGENT_WEBHOOK_DEFAULT_SPEED_MPS` | `0.1` | 仅 Stage 1 validation Pi 运行时使用；product 参数编译器忽略。 |
| `AGENT_WEBHOOK_TOOL_PROFILE` | `product` | `product` 或 `validation`；必须与 Wrapper profile 一致。 |
| `AGENT_WEBHOOK_RUNTIME` | 按 profile | product 默认 `pi`；validation 默认 `validation`，也可显式设置。 |
| `AGENT_WEBHOOK_MODEL_PROVIDER` | `siliconflow` | product Pi session 使用的 provider ID。 |
| `AGENT_WEBHOOK_MODEL_ID` | `zai-org/GLM-5.2` | product Pi session 的文本模型；不用于 Stage 3 视觉验证。 |
| `AGENT_WEBHOOK_MODEL_BASE_URL` | `https://api.siliconflow.cn/v1` | OpenAI-compatible API 根 URL。 |
| `AGENT_WEBHOOK_MODEL_API_KEY` | macOS Keychain | 可选明文环境变量覆盖；不得写入仓库。 |

普通 instruction/reply MVP 没有身份校验、签名或重放防护，只能部署在受信任网络。

macOS 默认从专用 Keychain 条目读取模型密钥：

```bash
read -r -s siliconflow_key
security add-generic-password -U \
  -a siliconflow \
  -s agent-webhook-gateway-siliconflow \
  -w "$siliconflow_key"
unset siliconflow_key
```

模型 provider、ID 和 URL 由 Gateway 显式注入 Pi session；`ValidationUserTextAgent`
仍是无模型规则运行时。更换主模型不改变视觉 verifier，也不改变机器狗 MCP、
导航或任务状态机。

Stage 1 无模型启动示例：

```bash
export AGENT_WEBHOOK_TOOL_PROFILE=validation
export AGENT_WEBHOOK_RUNTIME=validation
export AGENT_WEBHOOK_MCP_URL=http://127.0.0.1:9991/mcp
node dist/cli.js
```

该验证 Agent 只接受不超过 1 米的前进、回到起点、状态/轨迹查询和停止。MCP 的
`accepted` 或 `Navigation goal reached` 文本不作为物理完成证据；必须检查
`get_robot_summary` 的 fresh odometry 和实际位移。

## 行为

- 输入 JSON 只能包含非空的 `instruction_id` 和 `text`。
- 新事件和相同文本的幂等重投返回 `202`；同一 ID 对应不同文本返回 `409`。
- product 普通事件按 SQLite 受理顺序进入无工具 Pi 参数编译器；只接受
  `go_to_place + destination` 或无额外字段的 `follow_person`。
- `follow_person` 固定请求“启动时画面中央的人”，只有官方返回
  `Starting to follow` 才回复已开始；它不创建 task binding，也没有 canonical
  terminal snapshot。
- Gateway 从 `instruction_id` 确定性生成 task ID；模型不能提供或覆盖 task ID、
  UTC 时间、priority 或任务状态。
- `start_task` accepted、queued、navigating 或 recovering 都不会产生完成回复。
  只有同一 task ID 进入 completed/failed/cancelled 且 `active=false` 后才创建
  outbox 事件。
- “停”或 `stop` 的精确规范化匹配绕过 Agent，单次调用 `stop_all`。
- product 编译器没有低层运动、`navigate_with_text`、exploration、patrol 或 sport
  tools；地点任务不能绕过 `MissionExecutor`。唯一例外是明确的 `follow_person`，
  它直接启动官方 DimOS 后台技能。Stage 1 validation profile 仍只注册五个验收工具。
- `stop_all` 由底层统一尝试停止定时速度、定点导航、探索、巡逻、散步和官方人员跟随；Agent 和快速路径都不再调用专项停止工具。
- Agent 或停止调用失败时仍产生普通回复事件，文本固定为“暂时无法完成此请求，请稍后重试。”。
- outbox 先持久化再回调。回调失败只重投同一 `reply_id`，不会重跑 Agent 或 MCP 工具。
- 进程启动时，已有 task binding 的 `processing` 指令只恢复
  `get_task_status` 监控，绝不重新调用 `start_task`；没有 binding 的旧中断指令
  fail-closed 为固定失败回复。

直接连接 maintenance MCP 的其他 Host 仍可能调用通用运动工具；product Gateway
的无工具编译器和 product Wrapper allowlist 不等同于底层维护面的全局权限系统。

普通 HTTP schema 见 `docs/agent-input-webhook-integration.md`。

## 开发

```powershell
npm test
npm run check
```

### 本地 dry-run 端到端演示

不安装 DIMOS、不配置模型认证且不连接真实机器狗时，可运行：

```powershell
npm run demo:dry-run
```

该命令保留 Stage 1 validation 回归：使用临时端口和临时 SQLite 数据库启动真实
网关核心，并在进程内替身化 validation Agent、Wrapper、底层 MCP 和回复接收端。
它提交一条定时前进指令，在 Agent 仍被阻塞时再提交 `STOP`，并自动断言：

- 两条指令都收到完整的 `agent.reply.completed` 回调，且停止回调先返回；
- `move_forward` 和 `stop_all` 在包装器及底层替身中各调用一次，参数原样转发；
- 停止口令绕过忙碌的 Agent，固定 Agent 只运行一次。

成功时进程输出 `dry-run e2e passed` 和调用摘要，随后删除临时数据库。`npm test` 会自动执行同一场景。

主要扩展边界：

- 新的用户文本运行时实现 `UserTextAgent`；
- 新的 product 任务编译器实现 `TaskParameterCompiler`，不得持有 MCP 工具；
- 新的 MCP 传输实现 `McpToolCaller`；
- 新的回复传输实现 `ReplyEventDelivery`；
- Webhook schema、稳定 ID、固定会话串行语义和 outbox 不得由适配器改变。
