# VibeHealth Phase 03 — Context Engine 实施规格

版本 1.0.0-draft | 2026-12-04 | 已实现独立模块；真实 OS 未验证

权威来源是交付包 `01-CONTEXT-SPEC.md`。本文记录本工作树的落地形状与偏差。

## 1. 目标与边界

把有限、可验证的系统信号变成 Phase 02 Health Engine 可消费的 v1 信封；提供专注/安静/暂停/隐藏、显式工作会话、时间连续性与权限治理。

未接入：`electron/main.cjs` 正常启动、真实 `state.json`、Phase 04 调度、Phase 05 UI、真实 Coding Agent、网络、相机。

## 2. 模块

```
src/context/
  index.cjs          公开 API
  policy.cjs         默认参数与校验
  clock.cjs          注入时钟与连续性检查
  normalizer.cjs     信号白名单
  reducer.cjs        纯状态转移
  intervals.cjs      有界区间
  lifecycle.cjs      generation 与观测段
  bridge.cjs         Health 信封
  snapshot.cjs       不可变快照
  capabilities.cjs   能力旗标
  controller.cjs     串行、定时器、桥接
  adapters/fake.cjs
  adapters/electron.cjs
  adapters/task-hint.cjs
  data/signal-policy.json
scripts/context-probe.cjs
```

纯核心不 import Electron、fs、网络、`Date.now`、`Math.random`。适配器由调用方注入。Electron 适配器只在 `app.ready` 且控制器已因授权调用 `start` 之后订阅。

## 3. 默认参数（UX，非医学）

| 参数 | 值 |
|---|---|
| poll_ms | 5000 |
| inactivity_threshold_sec | 300 |
| max_interval_ms | 15000 |
| wall_drift_tolerance_ms | 5000 |
| manual_work_ttl_ms | 600000 |
| task_hint_ttl_ms | 120000 |

## 4. 与 Health 契约的对齐

- `WORK_INTERVAL` 只在相邻两次 `ACTIVE_ESTIMATE`、同一会话、授权工作窗、`0 < delta <= 15000`、无 blocker、无墙钟异常时发给 Health，来源 `os_signal`（夹具模式为 `synthetic`）。
- 空闲与边界区间只计入本地 `bounded_unknown_ms`。Health `assessWorkInterval` 拒绝非 `ACTIVE_ESTIMATE`。
- 「仍在工作」不产生 `WORK_INTERVAL`。本地 `self_reported_work_ms` 与 `manual_work_remaining_ms` 可供后续 UI。
- `CALENDAR_CHANGED` 只以 `user_control` 发出。OS 墙钟/时区异常结束观测段，不冒充 `os_signal` 日历事件。
- 不发出 `ACTION_REPORTED` / `OFFERED` 及任何调度回执。

## 5. 快照

`getContextSnapshot` 冻结输出。`actual_sitting_ms` / `actual_screen_gaze_ms` / `actual_drink_ml` / `actual_sleep_ms` 恒为 `null`。`coverage_ratio = estimated / (estimated + bounded_unknown)`，分母为 0 时为 `null`，不含无界缺口。
