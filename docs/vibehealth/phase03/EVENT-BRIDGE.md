# Context → Health Engine Bridge v1（落地）

Draft 对齐现行 `src/health/contract.cjs`。交付包 `02-EVENT-BRIDGE.md` 的示例在来源枚举上有两处与契约冲突，以契约为准（见 T-008 决策记录）。

## 公开端口

```js
const { createContext, reduceContext, getContextSnapshot, createContextController, createHealthPort } = require('./src/context/index.cjs')
const controller = createContextController({ adapter, clock, healthPort, sourceMode })
controller.start({ consent: { work_proxy: true }, workWindow: true, userInitiated: true })
controller.setMode('focus', true)
controller.declareStillWorking()
controller.stop('pause')
```

- `sourceMode: 'fixture'`：全部 `synthetic`，只允许 prototype 注册表。
- `sourceMode: 'live'`：按真实来源映射，只允许 release 注册表。禁止 live→prototype 与 synthetic→release。

## 映射（live）

| Context | Health kind | source / quality |
|---|---|---|
| 首次合格观测 | SESSION_BEGIN | os_signal / inferred；用户显式开窗为 user_control / self_reported |
| 相邻 active 样本 | WORK_INTERVAL | os_signal / inferred；payload device_state=ACTIVE_ESTIMATE |
| 空闲或边界 | （不发给 Health） | 本地 bounded_unknown_ms |
| lock/suspend/login inactive | DEVICE_STATE_CHANGED 然后 SESSION_END | os_signal / observed |
| 恢复后新样本 | 新 SESSION_BEGIN | 新 session_id |
| consent | CONSENT_CHANGED | user_control / self_reported；无观测流也可发，不重开采集 |
| focus/quiet/hidden/pause | USER_MODE_CHANGED | user_control / self_reported |
| 仍在工作 | 无 WORK_INTERVAL | 本地 TTL |
| 显式时区变更 | CALENDAR_CHANGED | user_control；然后结束观测段 |
| 停止/撤权/缺口 | SESSION_END | user_control 或 os_signal |
| task_hint | 无 Health 事件 | 仅快照 |

下游拒绝：关闭观测、`candidate_gate=false`，需要显式 `retry()`，不重放。

控制事件在无观测流时仍更新本地策略。Health 的 `CONSENT_CHANGED` / `USER_MODE_CHANGED` 不要求 `session_active`，因此不必为了传控制而假开 SESSION_BEGIN。
