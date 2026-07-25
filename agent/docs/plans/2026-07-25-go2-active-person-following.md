# Go2 主动人员跟随开发计划

> **执行要求：** 实施时使用 `executing-plans` skill，按任务顺序逐项完成；每一步先写失败测试，再写最小实现。真机移动测试必须单独获得当次明确授权。

**目标：** 让用户对上层 Agent 说“跟着我”后，Go2 能在 Mac 本地识别人、持续跟踪、保持约 1.5 米距离，并通过现有地图与 A* 导航绕开障碍；说“停”时沿用现有 `stop_all` 立即终止。

**推荐架构：** 保留上层 Agent 的对话与意图解析；下层复用 `PerceiveLoopSkill` 的本地 Moondream 初始检测，用 OpenCV CSRT 做 Mac 可运行的短时跟踪，并定期重新检测以抑制漂移；通过点云和 TF 把人员位置投影到地图坐标，生成距离人员约 1.5 米的滚动目标，再交给现有 `ReplanningAStarPlanner`、`MovementManager` 和 Go2 底盘执行。禁止直接复用官方跟随器的速度输出作为最终方案，因为它明确不做避障。

**技术栈：** Python 3.10–3.12、DiMOS `0.0.14b1`、Moondream、本地 OpenCV CSRT、Go2 相机/雷达/TF、DiMOS `ReplanningAStarPlanner`、MCP、TypeScript Pi Agent。

---

## 1. 调研结论与当前边界

### 1.1 官方确实提供主动跟随

官方代码位于：

- `dimos/dimos/agents/skills/person_follow.py`
- `dimos/dimos/robot/unitree/go2/blueprints/agentic/_common_agentic.py`
- `dimos/dimos/robot/unitree/go2/blueprints/agentic/unitree_go2_agentic.py`

官方 `PersonFollowSkillContainer` 暴露：

- `follow_person(query, initial_bbox=None, initial_image=None)`
- `stop_following()`

官方 Agentic Blueprint 已组合这个模块。因此在满足依赖的官方运行环境中，Agent 调用 `follow_person` 就会启动后台跟随。

### 1.2 当前项目不能直接开启

当前真机进程公开的 21 个工具里没有 `follow_person` 或 `stop_following`。这是主动设计，不是连接错误：

- `components/dimos-mcp/src/dimos_dog_mcp/blueprint.py` 没有组合 `PersonFollowSkillContainer`。
- `components/dimos-mcp/src/dimos_dog_mcp/tool_contract.py` 明确从公开契约排除了跟随工具。
- 包装器和 `agent-webhook-gateway` 同样只注册现有 21 个工具。
- 下层 `StandaloneAgentBridge` 不保存或理解聊天；会话属于上层 Pi Agent。下层只执行 MCP 工具和视觉 continuation。

### 1.3 官方实现不适合原样启用

有两个硬阻塞：

1. `EdgeTAMProcessor` 在没有 `torch.cuda.is_available()` 时直接报错。当前开发机是 Apple Silicon，CUDA 不可用，只有 MPS。
2. 官方 `PersonFollowSkillContainer` 源码明确说明“不做避障”，并直接发布 `cmd_vel`。它不会使用当前项目已有的代价地图和 A* 重规划。

另外，官方初次文本检测默认用 Qwen 和 `ALIBABA_API_KEY`。虽然 `look_out_for` 可以把 `initial_bbox` 和 `initial_image` 传给 `follow_person` 从而跳过这次 Qwen 请求，但仍无法解决 CUDA 与避障两个问题。

## 2. 方案比较

### 方案 A：原样启用官方 `PersonFollowSkillContainer`

- 优点：改动最少；工具名称与官方一致。
- 缺点：当前 Mac 无 CUDA，无法运行 EdgeTAM；无障碍物避让；直接速度控制会绕过当前 A*。
- 结论：不采用。

### 方案 B：把官方 EdgeTAM 放到远程 NVIDIA 主机

- 优点：保留官方高质量分割跟踪；不受 Mac GPU 限制。
- 缺点：增加网络延迟、远程部署和断线处理；官方直接速度控制仍无避障。
- 结论：作为后续高精度跟踪升级，不作为第一版。

### 方案 C：Mac 本地混合跟随

- 优点：无需训练、无需外部视觉 API、当前 Mac 可运行；能复用现有雷达地图和 A* 避障；保留以后替换跟踪器的接口。
- 缺点：CSRT 在多人交叉时可能漂移，必须增加周期性重新检测与失联停止。
- 结论：推荐实施。

## 3. 目标交互

实施完成后，上层 Agent 对用户话术的映射应为：

- “跟着我”或“跟着穿红衣服的人”：
  1. 调用 `look_out_for`；
  2. 视觉命中后通过 continuation 调用 `follow_person`；
  3. 下层进入后台跟随。
- “别跟了”“停止跟随”“停”：
  - 统一调用现有 `stop_all`，不再新增第二套公开停止语义。
- “你还在跟吗”：
  - 调用新增的 `following_status`，只报告下层状态，不虚构物理结果。

推荐的启动 continuation：

```json
{
  "description_of_things": ["person"],
  "then": {
    "tool": "follow_person",
    "args": {
      "query": "person",
      "initial_bbox": "$bbox",
      "initial_image": "$image"
    }
  }
}
```

第一版不能仅凭“person”在多人环境中可靠判断谁是用户。真机验收时应先保证画面中只有一个目标人，或使用清楚的外观描述。多人重识别属于后续阶段，不能把 CSRT 的框误称为身份识别。

## 4. 实施任务

### Task 1：建立纯逻辑跟随状态机

**Files:**

- Create: `components/dimos-mcp/src/dimos_dog_mcp/person_follow_policy.py`
- Create: `components/dimos-mcp/tests/test_person_follow_policy.py`

**Step 1：先写失败测试**

覆盖：

- 状态只允许 `idle -> acquiring -> following -> lost/scanning -> idle`。
- 相机帧超过 0.5 秒、点云/里程计超过 1 秒时必须进入停止状态。
- 人员短暂丢失时只允许原地旋转搜索，不允许平移。
- 丢失超过 5 秒必须进入 `idle`。
- 距离目标小于 1.2 米时不后退；第一版禁止自动倒车。
- 目标地图位置移动小于 0.30 米时不重复提交 A* 目标。
- A* 目标更新频率不超过 2 Hz，防止持续重规划抖动。

**Step 2：运行测试并确认失败**

```bash
cd <repo>/agent/components/dimos-mcp
<repo>/dimos/.venv/bin/python -m unittest tests.test_person_follow_policy -v
```

**Step 3：实现最小纯函数/状态对象**

状态机不得导入相机、MCP 或 Go2 连接，保证能用录制数据和单元测试验证。

**Step 4：测试通过**

运行上面的单测命令。

### Task 2：实现 Mac 本地跟踪适配器

**Files:**

- Create: `components/dimos-mcp/src/dimos_dog_mcp/person_tracker.py`
- Create: `components/dimos-mcp/tests/test_person_tracker.py`
- Reference only: `dimos/dimos/perception/object_tracker_2d.py`

**Step 1：先写失败测试**

覆盖：

- 接受 `[x1, y1, x2, y2]` 和对应初始图像。
- 拒绝越界、零面积和过旧 bbox。
- CSRT 初始化失败时返回结构化错误，不启动运动。
- 跟踪丢失时发布空结果并通知状态机。
- 停止后线程退出，不能继续产生 bbox。
- 静止的人不能因为 bbox 连续相同而被误判为“tracker 卡死”。

**Step 2：实现 `PersonTracker` 协议和 CSRT 实现**

不要直接修改官方 `ObjectTracker2D`。先在自研组件中做薄适配器，方便未来替换成远程 EdgeTAM、SAM2 或其他 tracker。

**Step 3：增加周期性重新检测接口**

每 1–2 秒允许上层检测器对当前跟踪框进行校验；当重新检测与跟踪框 IoU 太低时进入 `lost`，不能静默切换到另一个人。

**Step 4：运行测试**

```bash
cd <repo>/agent/components/dimos-mcp
<repo>/dimos/.venv/bin/python -m unittest tests.test_person_tracker -v
```

### Task 3：将人员位置转换为避障导航目标

**Files:**

- Create: `components/dimos-mcp/src/dimos_dog_mcp/person_follow_target.py`
- Create: `components/dimos-mcp/tests/test_person_follow_target.py`
- Reference only: `dimos/dimos/navigation/visual_servoing/detection_navigation.py`
- Reference only: `dimos/dimos/navigation/bbox_navigation.py`
- Reference only: `dimos/dimos/navigation/replanning_a_star/module.py`

**Step 1：先写失败测试**

覆盖：

- 使用 bbox、当前图像、点云和 TF 估算人员地图坐标。
- 生成位于机器人与人员之间、距人员 1.5 米的地图目标。
- 深度无效、TF 缺失、点云过旧或目标落在不可通行区域时不提交目标。
- 人员距离已处于 `1.2–1.8 m` 时取消/保持，不产生前进命令。
- 新目标小于 0.30 米变化时不触发重规划。

**Step 2：实现 `PersonTargetEstimator`**

复用官方 2D→3D 投影思路，但输出 `PoseStamped(frame_id="map")`，不输出 `Twist`。

**Step 3：只通过 `NavigationInterfaceSpec.set_goal()` 提交目标**

运动必须经过现有 `ReplanningAStarPlanner -> MovementManager -> GO2Connection`，不要从跟随模块直接发布平移速度。

**Step 4：运行测试**

```bash
cd <repo>/agent/components/dimos-mcp
<repo>/dimos/.venv/bin/python -m unittest tests.test_person_follow_target -v
```

### Task 4：实现后台 MCP 跟随技能

**Files:**

- Create: `components/dimos-mcp/src/dimos_dog_mcp/person_follow.py`
- Create: `components/dimos-mcp/tests/test_person_follow_skill.py`

**Step 1：先写失败测试**

覆盖：

- `follow_person` 必须声明 `CAP_MOVEMENT` 和后台生命周期。
- 未收到相机、点云或里程计时返回错误，不能产生目标。
- 使用 continuation 传入的检测帧初始化 tracker。
- 后台线程只以最多 2 Hz 更新导航目标。
- 失联时先取消导航，再进入限时原地扫描；超时后停止。
- `following_status` 返回 `idle/acquiring/following/lost`、目标描述、最近观测年龄和最近导航状态。
- 内部 `stop_following()` 必须取消导航、停止 tracker、结束线程并等待退出。

**Step 2：实现技能容器**

公开：

- `follow_person(query, initial_bbox, initial_image)`
- `following_status()`

内部保留：

- `stop_following()`，但不加入公开 MCP 契约；统一由 `stop_all` 调用。

**Step 3：处理运动互斥**

跟随启动时必须占用 `CAP_MOVEMENT`。探索、巡逻、散步或导航正在运行时，应返回明确的冲突错误，不能并发抢占速度控制。

### Task 5：接入下层 Blueprint、公开契约和统一停止

**Files:**

- Modify: `components/dimos-mcp/src/dimos_dog_mcp/blueprint.py`
- Modify: `components/dimos-mcp/src/dimos_dog_mcp/tool_contract.py`
- Modify: `components/dimos-mcp/src/dimos_dog_mcp/go2_stop.py`
- Modify: `components/dimos-mcp/tests/test_dimos_integration.py`
- Modify: `components/dimos-mcp/tests/test_stroll_policy.py`
- Modify: `components/dimos-mcp/tests/test_stop_all.py`

**Step 1：更新失败断言**

公开工具从 21 个增加为 23 个：

- `follow_person`
- `following_status`

继续隐藏：

- `stop_following`
- 其他专项停止工具

**Step 2：组合新模块**

只在 Go2 Blueprint 中组合跟随模块；dry-run 仍公开相同工具 schema，但调用 `follow_person` 返回 `required_mode: "go2"`。

**Step 3：扩展 `stop_all`**

停止顺序增加 `following`，即使该停止失败也要继续执行导航取消和最终本地零速度。

**Step 4：运行下层测试**

```bash
cd <repo>/agent/components/dimos-mcp
<repo>/dimos/.venv/bin/python -m unittest discover -s tests -v
```

### Task 6：更新 MCP 包装器

**Files:**

- Modify: `components/agent-framework/dimos-mcp-wrapper/src/dimos_mcp_wrapper/dog_tools.py`
- Modify: `components/agent-framework/dimos-mcp-wrapper/src/dimos_mcp_wrapper/server.py`
- Modify: `components/agent-framework/dimos-mcp-wrapper/tests/test_dog_tools.py`
- Modify: `components/agent-framework/dimos-mcp-wrapper/tests/test_dimos_integration.py`

**Step 1：先把契约测试改为 23 个工具并确认失败**

**Step 2：增加同名、单次、无重试转发**

- `follow_person(query, initial_bbox, initial_image)`
- `following_status()`

包装器不得自己运行跟踪、不得缓存 bbox、不得把调用成功解释成真机已经跟随。

**Step 3：运行测试**

```bash
cd <repo>/agent/components/agent-framework/dimos-mcp-wrapper
<repo>/dimos/.venv/bin/python -m unittest discover -s tests -v
```

### Task 7：更新上层聊天 Agent

**Files:**

- Modify: `components/agent-framework/agent-webhook-gateway/src/agent-runtime.ts`
- Modify: `components/agent-framework/agent-webhook-gateway/test/agent-runtime.test.ts`

**Step 1：先写失败测试**

断言：

- 固定 Agent 注册 23 个工具。
- 系统提示词把“跟着我”映射为 `look_out_for` + `follow_person` continuation。
- “停止跟随”映射为 `stop_all`。
- 上层回复只说明命令是否被 MCP 接受，不能声称已经锁定正确的人。
- 多人且用户描述不明确时必须先追问外观，不能任意选择最大 bbox。

**Step 2：增加两个工具 schema 和提示词**

`initial_bbox`、`initial_image` 只用于视觉 continuation；普通用户不需要手工填写。

**Step 3：运行检查**

```bash
cd <repo>/agent/components/agent-framework/agent-webhook-gateway
npm test
npm run check
npm run build
```

### Task 8：更新使用文档和项目上下文

**Files:**

- Modify: `components/dimos-mcp/README.md`
- Modify: `components/agent-framework/dimos-mcp-wrapper/README.md`
- Modify: `components/agent-framework/agent-webhook-gateway/README.md`
- Modify: `docs/agent-input-webhook-integration.md`
- Modify: `USAGE.md`
- Modify: `CONTEXT.md`

必须写清：

- 当前实现是本地 Moondream + CSRT + 地图导航，不是官方 EdgeTAM。
- 不需要 `ALIBABA_API_KEY`，也不需要训练模型。
- `stop_all` 是唯一公开停止入口。
- 单人/明确外观是第一版前提；多人身份重识别未完成。
- 工具成功只代表命令被接受，不代表物理跟随已验证。

## 5. 分阶段验证

### Gate 0：静态与单元测试

- 所有 Python/TypeScript 测试通过。
- `tools/list` 在下层、包装器和固定 Agent 三层都精确为同一组 23 个工具。
- 当前项目已有的导航恢复微调测试必须继续通过，不能因跟随功能回退。

### Gate 1：离线录制回放，不连接狗

- 使用录制的相机、点云、TF 和里程计。
- 验证 bbox 连续性、人员地图位置、1.5 米滚动目标和 A* 路径。
- 人员消失时导航目标被取消，5 秒后进入 `idle`。
- 不产生真实 `cmd_vel`。

### Gate 2：真机原地识别

- 机器狗站立但不允许平移。
- 验证“跟着我”能锁定单一人员，`following_status` 正确变化。
- 验证人员离开画面后只产生有限原地扫描，并能由 `stop_all` 结束。

### Gate 3：空旷场地低速跟随

- 线速度上限先设为 `0.15 m/s`，第一版关闭自动倒车。
- 目标距离验收范围 `1.2–1.8 m`。
- `stop_all` 后 1 秒内状态变为 `idle`，导航取消，速度归零。

### Gate 4：静态障碍绕行

- 在人和狗之间设置宽裕的静态障碍物。
- 路径必须来自 `ReplanningAStarPlanner`，不能用直线速度穿向人员。
- 目标移动后重规划频率不超过 2 Hz，不能在障碍边缘来回抖动。

### Gate 5：动态遮挡与多人边界

- 短暂遮挡后只重新捕获与原 bbox/外观一致的人。
- 无法确认身份时停止并向上层报告“目标丢失”，不能切换到路人。
- 多人可靠重识别如果不达标，明确留到第二阶段，不阻塞单人 MVP。

## 6. 完成标准

只有同时满足以下条件，才可声称“主动跟随已完成”：

1. 用户可通过上层聊天输入启动，不需要手工输入 bbox。
2. 下层实际存在 `follow_person` 和 `following_status`，且 `stop_all` 能终止它。
3. 当前 Mac 不依赖 CUDA、Alibaba 或外部视觉 API。
4. 人员目标通过现有地图/A* 导航执行，而不是直接直线速度跟随。
5. 单人空旷、静态障碍、短暂遮挡和停止四类真机测试均有实际遥测证据。
6. 多人身份边界被如实记录，未验证的能力不作完成声明。

## 7. 第二阶段升级选项

在第一版稳定后，再评估：

- 把 `PersonTracker` 实现替换为远程 NVIDIA EdgeTAM/SAM2，而不改 MCP 和导航层。
- 增加人物 ReID/衣着特征，降低多人切换风险。
- 将智能戒指的“跟随/停止”事件映射到同一上层 Agent 指令，不直接绕过 `stop_all`。
- 在地图界面叠加人员估计点、滚动目标、A* 路径和跟随状态。
