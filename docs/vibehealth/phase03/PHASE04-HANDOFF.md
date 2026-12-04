---
task_ref: "work/active/T-008-context-engine/task.yaml"
subject: "git:71a1a2eedb3e891e84ec065d51cfc9964de7b968"
subject_ref: ""
subject_paths:
  - "src/context/adapters/electron.cjs"
  - "src/context/adapters/fake.cjs"
  - "src/context/adapters/task-hint.cjs"
  - "src/context/bridge.cjs"
  - "src/context/capabilities.cjs"
  - "src/context/clock.cjs"
  - "src/context/controller.cjs"
  - "src/context/data/signal-policy.json"
  - "src/context/index.cjs"
  - "src/context/intervals.cjs"
  - "src/context/lifecycle.cjs"
  - "src/context/normalizer.cjs"
  - "src/context/policy.cjs"
  - "src/context/reducer.cjs"
  - "src/context/snapshot.cjs"
  - "test/context/adapter.test.cjs"
  - "test/context/bridge.test.cjs"
  - "test/context/fixtures.test.cjs"
  - "test/context/fixtures/scenarios.json"
  - "test/context/helpers.cjs"
  - "test/context/policy.test.cjs"
  - "test/context/purity.test.cjs"
  - "scripts/context-probe.cjs"
  - "package.json"
  - "docs/vibehealth/phase03/CONTEXT-SPEC.md"
  - "docs/vibehealth/phase03/EVENT-BRIDGE.md"
  - "docs/vibehealth/phase03/CAPABILITY-MATRIX.md"
  - "docs/vibehealth/phase03/ACCEPTANCE.md"
  - "docs/vibehealth/phase03/PLATFORM-VALIDATION.md"
  - "docs/vibehealth/phase03/IMPLEMENTATION-REPORT.md"
  - "work/active/T-008-context-engine/task.yaml"
---

# VibeHealth · Phase 04 交接（PHASE04-HANDOFF）

| 项 | 内容 |
|---|---|
| 版本 | 1（2026-12-04） |
| 性质 | Phase 03 → Phase 04（干预调度）的交接件 |
| 状态 | Context Engine 已实现并完成合成验收。G35 真实平台 BLOCKED。已提交到本地分支 `zianai/VibeHealth`，产品负责人已授权推送。 |
| 配套 | [CONTEXT-SPEC.md](CONTEXT-SPEC.md) · [EVENT-BRIDGE.md](EVENT-BRIDGE.md) · [ACCEPTANCE.md](ACCEPTANCE.md) |

## 1. 这份文件是什么

离开者的陈述。接手的人应当对照仓库核实。文件头 `subject` 绑定 Context 源码、测试、probe、`package.json`、Phase 03 其余文档与任务记录在提交 `71a1a2e` 时的精确内容；**本文件自身不在绑定范围内**。这些文件一旦被改动或提交，`subject` 就不再匹配，那时以文件本身为准。

## 2. 交接状态

### 2.1 已完成

- `src/context/` 纯核心 + 控制器 + fake/electron/task-hint 适配器。
- 53 条 context 测试，含 CTX-F01..F28。
- release Health 契约联调（fake OS，`os_signal`）。
- 隔离 probe 入口（默认不采集）。

### 2.2 未完成 / 阻塞

- Electron 二进制未安装；P01–P14 未跑。
- 真实 OS 事件从未进入 Health。
- 临床审核 pending。
- 主应用启动路径未接入 Context（有意为之）。
- 真实 Coding Agent 未接；task_hint 仅合成。

### 2.3 给 Phase 04 的输入

Phase 04 调度应消费：

- `getContextSnapshot()`：`device_state`、`presentation_suppressed`、`candidate_gate`、`work_window`、`consent`、`modes`、`blockers`、`estimated_work_ms`、`bounded_unknown_ms`、`coverage_ratio`、`task_hint`、`actual_* = null`
- Health `evaluate()` 的候选（临床门闩关闭时无医学数字）
- 抑制原因：focus/quiet、pause、无授权、硬 blocker、downstream_failed、legacy quiet/hidden 门闩
- 生命周期：pause/revoke 后必须新观测段；缺口不回填
- 合成 task_hint：只影响打扰时机，不影响工作代理

不要把快照里的估计分钟数显示成「你已久坐 X 分钟」。

### 2.4 Phase 04 进入条件

可以开始独立调度模块（合成夹具），当且仅当：

1. 阅读本文件与 `ACCEPTANCE.md` 的 G31–G37。
2. 不把真实候选展示接到桌宠，直到 G35 至少在目标 OS 上通过、且产品负责人授权接入。
3. 不修改 Context 的失败闭合规则来「凑」提醒。
4. 不提前做 Companion / 视觉重构 / 云 / 真实 Agent。

完整 Phase 03 结项还需要：G35 实机证据，或产品负责人批准缩小范围；临床审核仍是独立发布门闩。
