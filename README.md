# One Commander, One Paw

这是一个面向 Unitree Go2 的单仓库开发快照，把两套原本分开的代码放在一起：

- `dimos/`：DimOS 机器人运行时、Go2 连接、地图/导航、Studio、原生 macOS Viewer
  启动器，以及当前 S1-S3 任务实现。
- `agent/`：朋友仓库中的机器人 MCP、MCP Wrapper 和 Agent Webhook Gateway。

## 产品定位：面向行动不便者的具身照护代理

One Commander, One Paw 希望补上固定摄像头和手机无法完成的最后一步：当用户不能
亲自到场时，让机器人替他去看、去找、去确认，并在需要时找人求助。

### 1. 机器人扮演什么角色，为谁解决什么问题

目标用户是卧床老人、术后恢复者和其他行动不便人群。Go2 在系统中不是医疗判断者，
而是一个可移动的具身照护代理：

- 代替用户前往另一个房间查看现场；
- 寻找物品、照护者或家庭成员；
- 到床边确认状况并回传结果；
- 在识别到潜在风险时通知人类接手。

### 2. “感知—决策—行动”闭环与人工边界

```mermaid
flowchart LR
    R["戒指语音 / 手势或电脑指令"] --> A["Agent 理解任务与风险分级"]
    A --> D{"普通需求还是风险事件"}
    D --> M["DimOS 建图、定位、导航与避障"]
    M --> G["Go2 到场查看、找人或传话"]
    G --> F["向用户和照护者反馈结果"]
    H["人类照护者"] -. "隐私、身体接触、医疗判断、紧急处置" .-> D
    H -. "最终决策" .-> F
```

导航、避障、查看、找人和返回可以由系统自主执行；涉及隐私、身体接触、医疗判断
或紧急处置时，必须由人类作最终决定。本项目不是医疗器械，也不替代护理人员。
戒指是目标输入方式；当前仓库中更稳定的入口仍是电脑文本或 Gateway Webhook，
不能把尚未完成的戒指硬件接入描述为已经交付。

### 3. DimOS 能力、自研内容与当前进度

项目使用 DimOS 连接 Unitree Go2，并复用其建图、导航、避障、基础感知和机器人
运行时能力。在此基础上，Pi Agent 框架负责承载自然语言理解、任务拆解、语义地点、
通知升级、任务状态与结果闭环；MCP Wrapper 负责把 Agent 的高层意图安全地传给
唯一机器人 Runtime。其中通知升级和完整照护闭环仍处于开发验证阶段。

此前的受控真机测试曾完成指定点位导航、基础任务执行和状态反馈；当前仓库版本仍需
重新完成一次完整真机回归。DimOS 提供的官方模块具备自动寻路、探索、建图和避障
的基础能力，但这不等于已经达到无人值守的家庭照护水平：动态人物跟踪、持续观察
特定目标、复杂环境重定位，以及视觉结果和真实空间距离的稳定对齐仍在开发中。

### 4. 现场演示条件

- 一块平整、无楼梯且允许机器人通行的室内区域；
- 一张预先建立的地图，或若干已经确认的导航点；
- “老人位置”和“照护者位置”两个明确的演示区域；
- 机器狗、控制电脑和操作 App 位于同一局域网；
- 云端模型可用的稳定网络，以及一个备用热点；
- 一名现场操作员负责启动确认、急停和人工接管。

### 5. 首个目标购买用户与延展赛道

首个目标购买用户是家中有老人的年轻家庭成员。购买者是子女或其他年轻家属，
实际使用者是独居、白天独处或行动不便的老人。他们购买的不是一台遥控玩具，
而是一只能在家庭中移动、主动观察风险线索并及时反馈的机器狗。

目标产品在获得家庭授权并划定隐私范围后，可以巡查关键区域，关注跌倒、呼救、
长时间无响应或异常滞留等风险线索，并把现场画面、位置和机器人状态及时反馈给
家属或指定照护者。主动识别与紧急反馈目前仍是待开发和验证的产品能力，尚未达到
医疗或安防级可靠性，不能作为家庭唯一的紧急报警手段。

另一条具有潜力的延展赛道，是陪伴老年人进行户外直播和远程生活分享：机器狗可以
作为移动拍摄与第一视角终端，让老人更方便地记录散步、旅行和社区活动，也让家人
远程参与。该方向仍需进一步解决户外跟随、复杂地形、续航、网络稳定和公共隐私问题。

### 6. 团队背景与主要难点

团队成员主要来自游戏、产品和设计领域，没有专业机器人或机器学习背景。我们从零
开始借助 AI 学习机器人开发，优先复用 DimOS 已有能力，再通过 Agent 配置快速验证
需求。DimOS 显著降低了建图、导航和机器人控制的入门门槛，让非机器人团队也能做出
可运行的原型。

当前最大的技术缺口不是再接入一个更大的视觉模型，而是把“模型看到了什么”和
“目标在三维空间的哪里”可靠地连接起来。这涉及相机与雷达坐标对齐、距离估计、
机器人定位、多帧一致性和动态目标跟踪。团队曾尝试接入 Qwen-VL，但仅有图像判断
不足以稳定指导机器狗行动；这些空间计算与长期稳定性是下一阶段的重点。

目标链路是：

```mermaid
flowchart LR
    I["戒指 / 电脑 / 其他输入"] -->|"POST :8080/v1/instructions"| G["Agent Webhook Gateway"]
    G -->|"MCP :9991"| W["dimos-mcp-wrapper"]
    W -->|"MCP :9990"| R["唯一 dimos-dog-mcp Runtime"]
    R --> D["DimOS 地图 / 导航 / 任务状态机"]
    D --> GO2["Unitree Go2"]
```

> **必须保持单 Runtime。** 不要同时启动 `dimos-dog-mcp`、DimOS Native
> 硬件模式和另一个 Go2 Blueprint。它们会争抢 WebRTC、`9990`、`7779`、
> `3030` 和 Viewer 数据流。

## 目录

```text
.
├── dimos/
│   ├── dimos/                         # DimOS Python 核心
│   ├── extensions/go2-studio-agent/  # MissionExecutor / SemanticWorld / Studio skills
│   ├── apps/DimOS Native/            # 原生 macOS AppKit 源码
│   ├── scripts/                       # 启动、停止和构建脚本
│   └── docs/                          # 计划、验收记录和项目上下文
├── agent/
│   ├── components/dimos-mcp/          # 唯一产品机器人 Runtime，默认 :9990
│   ├── components/agent-framework/
│   │   ├── dimos-mcp-wrapper/         # MCP 转发层，默认 :9991
│   │   └── agent-webhook-gateway/     # 指令入口，默认 :8080
│   ├── CONTEXT.md
│   └── USAGE.md
└── docs/PROJECT_CONTEXT.md
```

## 支持环境

### 基础要求

| 依赖 | 版本/要求 | 用途 |
| --- | --- | --- |
| macOS | 12.6+，推荐 Apple Silicon | 当前原生控制台与 Rerun Viewer |
| Ubuntu/WSL2 | Ubuntu 22.04 或 24.04 | Agent 真机 GPU/WSL 部署路径 |
| Python | `>=3.10,<3.13`，推荐 `3.12` | DimOS、机器人 MCP、Wrapper |
| `uv` | 当前稳定版 | Python 环境和锁文件安装 |
| Node.js | `>=22.19.0` | Agent Webhook Gateway |
| npm | 随 Node.js 安装 | Gateway 依赖、构建和测试 |
| Git LFS | 可选 | 从 DimOS 上游下载模型或 replay 数据 |
| Xcode Command Line Tools | macOS 必需 | 编译 `DimOS Native.app` |
| Unitree Go2 | 与电脑同一局域网 | 真机 WebRTC、相机、雷达和运动 |

macOS 系统库：

```bash
xcode-select --install
brew install gnu-sed gcc portaudio git-lfs libjpeg-turbo python@3.12 pre-commit
curl -LsSf https://astral.sh/uv/install.sh | sh
```

Node.js 可通过 Homebrew 安装：

```bash
brew install node@22
```

### 关键软件库

完整、可复现的 Python 版本在 `dimos/pyproject.toml` 和 `dimos/uv.lock`。
主要运行库包括：

- NumPy、SciPy、Numba、Open3D、OpenCV：点云、体素地图和导航计算；
- Zenoh、DimOS LCM：模块间实时消息；
- Rerun SDK / `dimos-viewer`：原生 3D 雷达地图；
- `unitree-webrtc-connect>=2.1.2`：Go2 局域网连接；
- FastAPI、Uvicorn：Studio 和 HTTP MCP；
- `langchain-core==1.5.0`：DimOS MCP skill schema；
- Agent Gateway：`@earendil-works/pi-coding-agent==0.81.1`、
  `typebox==1.1.38`、TypeScript `5.9.3`、Vitest `4.1.9`。

`agent/components/dimos-mcp[go2]` 当前固定 ONNX Runtime `1.26.0` 和 CUDA 12
依赖，适合 Ubuntu/WSL2 + NVIDIA。macOS 的基础 Go2、地图和原生 Viewer 应使用
`dimos/` 的 CPU/Unitree 安装路径；不要在 macOS 强装
`onnxruntime-gpu[cuda,cudnn]`。

## 安装

```bash
git clone https://github.com/J9HSON/one-commander-one-paw.git
cd one-commander-one-paw
```

### 1. DimOS（macOS Go2 / Studio / 原生 Viewer）

```bash
cd dimos
uv sync \
  --extra unitree \
  --extra web \
  --extra visualization \
  --no-default-groups \
  --frozen
```

需要完整开发测试环境时：

```bash
uv sync --all-groups --frozen
```

仓库不提交编译后的 `.app`。在 macOS 重新构建：

```bash
./scripts/build_dimos_native_app.sh
open "apps/DimOS Native.app"
```

也可以启动 Studio：

```bash
.venv/bin/dimos studio
```

### 2. 机器人 MCP

默认模式是 `dry-run`，不会连接或移动真实机器狗：

```bash
cd ../agent/components/dimos-mcp
uv sync
uv run dimos-dog-mcp
```

Ubuntu/WSL2 + NVIDIA 真机环境：

```bash
uv sync --extra go2
mkdir -p "$HOME/.config/dimos-dog-mcp"
cp config/go2.env.example "$HOME/.config/dimos-dog-mcp/go2.env"
chmod 600 "$HOME/.config/dimos-dog-mcp/go2.env"
```

编辑私有 `go2.env`，再运行：

```bash
scripts/run-go2-mcp.sh
```

真实 Go2 的 product 模式至少需要：

```text
ROBOT_IP
DIMOS_DOG_MCP_MODE=go2
DIMOS_DOG_MCP_TOOL_PROFILE=product
DIMOS_MAP_ID
DIMOS_MAP_VERSION
DIMOS_PREMAP_FILE
DIMOS_SEMANTIC_WORLD_PATH
```

人员跟随初次视觉定位还需要私下配置
`DIMOS_QWEN_VL_API_KEY`。API Key、Unitree AES Key、地图文件和现场数据库不得提交
到 Git。

### 3. MCP Wrapper

另开终端：

```bash
cd agent/components/agent-framework/dimos-mcp-wrapper
uv venv --python 3.12
source .venv/bin/activate
uv pip install -e .
export DIMOS_MCP_WRAPPER_UPSTREAM_URL=http://127.0.0.1:9990/mcp
dimos-mcp-wrapper
```

### 4. Agent Webhook Gateway

再开终端：

```bash
cd agent/components/agent-framework/agent-webhook-gateway
npm ci --ignore-scripts
cp .env.example .env
npm run check
npm run build
npm run start
```

Gateway 必须连接 Wrapper：

```text
AGENT_WEBHOOK_MCP_URL=http://127.0.0.1:9991/mcp
```

输入端点：

```text
POST http://127.0.0.1:8080/v1/instructions
```

详细配置和任务语义见：

- [`agent/USAGE.md`](agent/USAGE.md)
- [`agent/components/dimos-mcp/README.md`](agent/components/dimos-mcp/README.md)
- [`agent/components/agent-framework/dimos-mcp-wrapper/README.md`](agent/components/agent-framework/dimos-mcp-wrapper/README.md)
- [`agent/components/agent-framework/agent-webhook-gateway/README.md`](agent/components/agent-framework/agent-webhook-gateway/README.md)

## 端口

| 端口 | 所有者 |
| --- | --- |
| `8080` | Agent Webhook Gateway |
| `9991` | `dimos-mcp-wrapper` |
| `9990` | 唯一机器人 MCP Runtime |
| `7779` | DimOS 地图/命令中心 |
| `3030` | DimOS 可视化 WebSocket |
| `9877` | 原生 Rerun 数据代理 |

## 验证

```bash
# DimOS Go2 Studio focused tests
cd dimos
uv run pytest extensions/go2-studio-agent/tests -q

# 机器人 MCP
cd ../agent/components/dimos-mcp
uv run python -m unittest discover -s tests -v

# Wrapper
cd ../agent-framework/dimos-mcp-wrapper
PYTHONPATH=src python -m unittest discover -s tests -v

# Gateway
cd ../agent-webhook-gateway
npm ci --ignore-scripts
npm run check
npm test
```

这些软件测试不等于真机完成任务。真机验收必须另外确认最新里程计、相机、雷达地图、
任务终态和实际到达误差。

## 未提交到本仓库的内容

为了让仓库保持可审查和可克隆，下列内容已经排除：

- `.venv`、`node_modules`、Python/TypeScript 缓存和编译产物；
- DimOS Git LFS replay 数据、模型权重、ONNX 文件和 DimSim GLB 场景资源；
- 现场相机截图、录像、Rerun 记录和运行日志；
- SQLite、预建图、语义地点数据库和空间记忆；
- 编译后的 macOS `.app`；
- API Key、AES Key、`.env` 和机器本地配置。

需要模型、replay 或官方演示数据时，从
[dimensionalOS/dimos](https://github.com/dimensionalOS/dimos) 上游按需获取，不要
把大文件重新提交到本仓库。

## 来源与许可证

- `dimos/` 基于 [dimensionalOS/dimos](https://github.com/dimensionalOS/dimos)，
  保留其 Apache-2.0 `LICENSE` 和源文件版权信息。
- `agent/` 基于
  [human-chocker-and-robot-dog/agent](https://github.com/human-chocker-and-robot-dog/agent)，
  保留其 `LICENSE`。

本仓库是当前开发快照，不代表上述上游项目的官方发布。
