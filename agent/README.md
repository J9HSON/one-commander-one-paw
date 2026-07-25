# Agent 机器人链路

本目录只保留朋友仓库中与 Go2 产品链路直接相关的代码，没有复制 Pi Harness 的
通用包源码、`node_modules` 或 Python 虚拟环境。

```text
components/
├── dimos-mcp/                              # 唯一机器人 Runtime，:9990
└── agent-framework/
    ├── dimos-mcp-wrapper/                  # MCP 转发与 profile，:9991
    └── agent-webhook-gateway/              # 指令、任务绑定和回复，:8080
```

安装、环境变量、端口和测试命令见仓库根目录
[`README.md`](../README.md)。完整的 Agent 架构约束与开发说明见：

- [`CONTEXT.md`](CONTEXT.md)
- [`USAGE.md`](USAGE.md)
- [`components/dimos-mcp/README.md`](components/dimos-mcp/README.md)
- [`components/agent-framework/dimos-mcp-wrapper/README.md`](components/agent-framework/dimos-mcp-wrapper/README.md)
- [`components/agent-framework/agent-webhook-gateway/README.md`](components/agent-framework/agent-webhook-gateway/README.md)

不要同时启动本目录的 `dimos-dog-mcp` 和 `../dimos/` 中另一个真实 Go2
Runtime。Agent、Wrapper 和 Studio 可以作为上层界面存在，但控制硬件的 Runtime
只能有一个。
