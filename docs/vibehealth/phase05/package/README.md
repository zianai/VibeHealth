# VibeHealth Phase 05A — Desktop Experience Design Baseline

> **状态：设计候选 / 等待产品负责人视觉确认。** 本交付包不是生产 UI 已完成或视觉已获批准的声明。

## 本轮交付

- 完整桌面信息架构、品牌视觉规范、组件规范与交互流程。
- 可交互静态 HTML/CSS/JS 原型，不依赖 npm 或网络。
- 6 张实际 Chromium 渲染截图：Today、Rhythm、Evidence、Settings、Quick Panel 和 Desktop Companion，另附一张总览拼图。
- T-009 设计任务记录和 Codex 执行提示词。

## 重要工程事实

审计的公开基线为 `zianai/VibeHealth`，默认分支 `main`，HEAD `51e3d35afd413d9fc8e2048f8820041d7bd6f66b`（2026-12-04）。仓库已有 `src/health/` 与 `src/context/`，但 README 明确说明尚未接入正常启动路径。当前公开仓库没有 `src/companion/`、`docs/vibehealth/phase04/` 或 Phase 04 实际任务记录。因此本轮仅做设计基线与原型，不假设 Companion Agent 已存在，也不做真实引擎接线。

`project/state.yaml` 当前 `active_task` 为 `T-008-context-engine`。T-008 handoff 当前，Phase 03 合成测试已交付；真实 OS 实测仍有阻塞。T-002 至 T-005 视觉/交互任务在仓库中均为 `awaiting-human-review`。本提案不会把这些未审基线说成已批准。

## 打开原型

直接打开 `design/vibehealth/phase05/prototype/index.html`。支持 `?view=today`、`?view=rhythm`、`?view=evidence`、`?view=settings`、`?view=quick`、`?view=desktop`。

原型中的数据均为**演示数据**。角色图区域使用鲸尾品牌标记作为占位，不重绘、不替换用户提供的蓝发鲸尾桌宠立绘。正式实现应复用仓库 `src/poses/` 与 `src/poses/sheets/` 现有资源。

## 下一步

1. 产品负责人审阅截图与 `BASELINE-DECISION.md`。
2. 明确未决产品决策（尤其 PD-01、PD-02、PD-03、PD-04、PD-07、PD-12、PD-13、PD-14）。
3. Phase 04 实际代码与接口交付后，再启动 Phase 05B 生产 UI 实施。
