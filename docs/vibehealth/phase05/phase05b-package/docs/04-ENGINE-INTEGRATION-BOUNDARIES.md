# Phase 05B — Engine Integration Boundaries

## 1. 现状核验

| 子系统 | 仓库现状 | Phase 05B UI 行为 |
|---|---|---|
| Legacy Scheduler | 当前生产入口实际使用 | 可真实读取/更新现有设置和状态 |
| Health Engine | `src/health/` 已实现纯逻辑与规则数据；临床审核 pending；未接正常启动路径 | 只读显示审核状态；不接实时候选，不替代 scheduler |
| Context Engine | `src/context/` 已实现纯逻辑与适配器；G35 真实 OS 验证 BLOCKED；未接正常启动路径 | 显示 UNKNOWN / NOT_CONNECTED；不显示实际工作暴露 |
| Companion Agent | 当前公开仓库未见 Phase 04 实际代码、测试、handoff | 不展示假聊天框，不声称 Agent 可用 |
| Coding Agent adapters | 未完成真实集成 | 不实现、不读取用户代码或窗口标题 |

## 2. 允许的 UI adapter

- `legacy-scheduler`：读取 `scheduler.viewModel(state)` 与 `pet:status`，更新仅限现有 `scheduler.updateSettings` 白名单。
- `evidence-index`：从 `evidence.json` 构造只读列表，严格过滤字段，不把 claim/参数送到 UI。
- `health-status`：常量状态 `NOT_INTEGRATED`，不得调用 `evaluate()` 生成可见提醒。
- `context-status`：常量状态 `UNKNOWN / NOT_CONNECTED`，不得启动 `createContextController` 或 Electron OS adapter。
- `companion-status`：`NOT_IMPLEMENTED`，不暴露模型调用。

这些 adapter 是 UI 端口/占位，不是伪造的引擎实现。建议用纯函数并为其添加单测。

## 3. 后续真正接线所需门禁

### Health

必须先有独立医学审核记录、release registry 批准状态、规则与参数版本审计，以及 Health/Companion 的实际契约联调。未完成前不展示医学数字或真实候选提醒。

### Context

必须完成 Phase 03 G35 的授权 Windows 实机验证（及目标平台单独验证），证明 OS 事件真实送达、休眠恢复、锁屏、撤权和资源预算。仅 API 存在或 fake adapter 测试通过不算。

### Companion

必须先完成 Phase 04 实际源码、接口契约、测试、故障回退、安全门禁与 handoff。UI 不得自行假设 Phase 04 交付包已经变成代码。

## 4. 数据诚实性

禁止以下映射：

- `getSystemIdleTime` → 实际久坐时长。
- 键鼠活动 → 实际视线/眨眼。
- 锁屏/休眠 → 已完成休息。
- 提醒倒计时结束 → 已完成健康行为。
- Agent task running/finished → 用户正在休息/已完成休息。
- 空数据 → 0。

任何缺失值保持 `null` 或 `UNKNOWN`，UI 需有明确空状态。
