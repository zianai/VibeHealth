# VibeHealth · Health Engine 事件契约 v1（EVENT-CONTRACT）

| 项 | 内容 |
|---|---|
| 版本 | 1（2026-12-04） |
| 状态 | **已实现并由合成测试覆盖**。Phase 03 起真实来源（OS 适配器）按本契约供事件；在此之前没有任何真实事件进入引擎 |
| 对应代码 | `src/health/contract.cjs`（枚举与校验）、`src/health/engine.cjs`（createState / reduce）、`src/health/evaluator.cjs`（evaluate / explain） |
| 与交付包的关系 | `04-EVENT-CONTRACT.md` 的语义全部保留；按工程需要调整的地方列在 §8 |

## 1. 公开接口

```js
const registry = loadRegistry({ evidence, rules, reviewManifest, mode })      // 默认 release
const state = createState({ config, registry, sessionId, initialLedger })
const { state: next, accepted, diagnostics, effects } = reduce(state, event, registry, { calendarResolver })
const { candidates, reference } = evaluate(next, registry, clock, calendarResolver)
const explanation = explain(candidates[0], registry)
const migration = migrateLegacySettings(legacyState)
```

- `loadRegistry` 校验结构、外键、单位、范围、版本与审核清单。`mode` 默认 `release`；`prototype` 必须显式带 `syntheticHarness: true`，否则抛错。
- `createState` 的所有规则默认关闭，只能由用户事件启用。`initialLedger` 是重启后恢复的最小去重账本，不含行为历史。
- `reduce` 不修改传入的状态，不做 I/O；被拒绝的事件返回**同一个**状态对象，`accepted: false`。
- `evaluate` 不改变状态；同一状态、同一时刻，候选集合与候选 ID 完全相同。
- `explain` 只输出注册表里已验证过的结构化内容。
- `clock` 与 `calendarResolver` 一律注入。引擎不读系统时钟、时区、环境变量。

## 2. 事件信封

```json
{"schema_version":1,"id":"synthetic-001","session_id":"test-session-1","sequence":1,"kind":"WORK_INTERVAL","wall_utc":"2026-12-04T01:00:30Z","monotonic_ms":30000,"source":"synthetic","quality":"inferred","payload":{"from_ms":0,"to_ms":30000,"device_state":"ACTIVE_ESTIMATE","work_window":true}}
```

- `wall_utc` 只接受带 `Z` 的 UTC；`monotonic_ms` 是非负安全整数。时长一律看单调时间，墙钟只用于日历与展示。
- `source`：`os_signal`、`user_self_report`、`user_control`、`scheduler`、`synthetic`。`synthetic` 只在原型模式被接受。
- `quality`：`observed`、`inferred`、`self_reported`、`unknown`。
- `payload` 严格白名单：多一个键就拒绝。窗口标题、按键、截图、诊断信息这类内容没有合法的位置。
- 会话内 `sequence` 严格递增；`id` 非空。

## 3. 顺序与幂等

| 情况 | 结果 |
|---|---|
| 同一 `id`、内容完全相同，再次送达 | 忽略。状态不变，序号不前进，`DUPLICATE_EVENT_IGNORED` |
| 同一 `id`、内容不同 | 拒绝：`EVENT_ID_CONFLICT` |
| `sequence` 小于或等于已处理的最大值 | 拒绝：`SEQUENCE_OUT_OF_ORDER` |
| `sequence` 跳跃 | 接受，但记 `SEQUENCE_GAP`，不连续计数加一，断开区间连续性，**不回填** |
| 单调时间小于上一个事件 | 拒绝：`MONOTONIC_TIME_REGRESSED` |
| `session_id` 与当前会话不符 | 拒绝：`SESSION_MISMATCH`。跨进程必须新建会话 |
| 行动 `action_id` 重复且内容相同 | 该事件被接受，行动不重复统计：`ACTION_DUPLICATE_IGNORED` |
| 行动 `action_id` 重复但内容不同 | 拒绝：`ACTION_ID_CONFLICT` |
| 已删除的行动再次送达 | 忽略：`ACTION_DELETED_IGNORED`（靠 ID 的哈希墓碑，不保留内容） |

## 4. 事件类型

| kind | payload | 引擎的处理 |
|---|---|---|
| `SESSION_BEGIN` | device_state, consent, work_window?, zone? | 开始一个观测段；不补记任何历史。会话已开始时拒绝 |
| `WORK_INTERVAL` | from_ms, to_ms, device_state, work_window | 合格的活跃区间计入工作代理；不合格的拒绝；超过工程上限的记为未知 |
| `DEVICE_STATE_CHANGED` | device_state | 锁屏或休眠：结束观测段、撤销候选、清空调度预算。不确定或未知：暂停累计、保留预算 |
| `USER_MODE_CHANGED` | mode, enabled | quiet / focus 抑制展示，估计继续；pause 结束观测段并停止采集；hidden 只管呈现 |
| `CONSENT_CHANGED` | work_proxy?, history_opt_in?, notifications? | 未授权不累计；撤回工作代理授权等同结束观测段 |
| `SETTINGS_CHANGED` | rules?, applicability?, sleep_plan?, work_window? | 更新设置。关闭规则会取消它的候选；**绝不自动启用任何规则** |
| `CALENDAR_CHANGED` | zone?, sleep_plan? | 重算日历窗口；不补发；启用跨时区防重复判断 |
| `OFFERED` | intervention_id, candidate_ids, occurrence_id? | 只允许当前有效且未被抑制的候选；同一 episode 不重复 |
| `ACCEPTED` | intervention_id | 接受邀请，不是行为完成 |
| `TIMER_STARTED` | intervention_id, timer_id, duration_ms | 只是开始一个可选的休息计时 |
| `TIMER_FINISHED` | intervention_id, timer_id | 只是定时到点。**不产生行动回执** |
| `SNOOZED` | intervention_id, duration_ms | 只改下一次展示时机，不动暴露预算 |
| `SKIPPED` / `DISMISSED` | intervention_id, scope | 结束展示，不记录完成；`scope: today` 到观测段结束前不再邀请 |
| `EXPIRED` / `CANCELLED` | intervention_id, reason? | 无响应或失效；不进入任何补发队列 |
| `ACTION_REPORTED` | action_id, action_kind, attributes, intervention_id? | 用户自报的行动，按明确属性分别匹配规则 |
| `HISTORY_DELETED` | scope | `history`：清会话内行动与饮水记录；`all`：再清设置、账本，并进入暂停 |
| `SESSION_END` | reason? | 停止计时，取消候选，不写任何记录 |

来源限制：`os_signal` 不能发 `ACTION_REPORTED`（Phase 02 只接受自报行为）；`scheduler` 只能发调度回执；用户类事件只能来自 `user_self_report`、`user_control`（测试里是 `synthetic`）。

## 5. 行动语义

`action_kind`：`look_away`、`walking`、`standing`、`stretching`、`other_movement`、`offscreen_break`、`extended_eye_rest`、`drink`、`wind_down_preparation`。

允许的属性（缺省即 `null`，不认识的属性拒绝）：`duration_ms`、`looked_far_confirmed`、`offscreen_confirmed`、`eye_rest_confirmed`、`volume_ml`、`intake_basis`（`direct_drinking_water` 或 `total_water`）、`alternative_chosen`。`volume_ml` 与 `intake_basis` 只属于 `drink`。

每条相关规则分别得到 `goal_met`（true / false / null）与 `opportunity_reset`（true / false）：

| 规则 | 满足目标 | 重排邀请 |
|---|---|---|
| R01 远眺 | 确认看了远处，且时长达标 | 目标满足；或明确离屏达到机会时长（目标满足与否为未知） |
| R02 活动 | 步行时长达标 | 步行达到短时阈值；或用户**显式选择**站立、伸展等作为替代行动 |
| R03 短离屏 | 确认离屏且时长达标 | 同左 |
| R03 较长眼休息 | 确认眼休息且时长达标 | 目标满足；或明确离屏达到「有意义的中断」（目标为未知） |
| R04 饮水检查 | 任何有效自报饮水 | 同左；没报体积时体积未知 |
| R06 睡前离屏 | — | 自报准备休息只处置今晚这一次 |

走路不推断远眺，离屏不推断远眺，关闭提示不产生饮水。没有报时长时，目标满足与否是未知，不是未达成。

## 6. 候选（InterventionCandidate）

下面是原型模式下一条真实候选的**节选**（`parameters` 只留了一项，`display` 略去内容）：

```json
{"id":"R02.MOVEMENT_BREAK/test-session-1/episode-1","rule_id":"R02.MOVEMENT_BREAK","rule_version":"1.0.0-draft","registry_version":"1.0.0-draft","ruleset_version":"1.0.0-draft","kind":"reminder","episode":"episode-1","occurrence_id":null,"window":null,"due_at_utc":"2026-12-04T01:30:00Z","trigger_basis":"work_proxy_since_opportunity","reason_code":"WORK_PROXY_INTERVAL_REACHED","quality":"inferred","estimated_work_ms":1800000,"actual_sitting_ms":null,"actual_screen_gaze_ms":null,"proposal_action":"gentle_movement","evidence_ids":["E05","E06"],"merge_family":"movement_break","parameters":{"interval":{"value":30,"unit":"min","value_ms":1800000,"parameter_status":"RESEARCH_INFORMED","origin":"default"}},"display":{"basis":"prototype_synthetic","medical_numbers":{},"user_preferences":{}},"offer_eligible":true,"suppress_reasons":[],"applicability_unmet":[],"clinical_review_status":"pending","release_approved":false,"mode":"prototype","synthetic":true}
```

- `id` 由规则、会话、episode 派生，不带随机数。日历规则的 episode 是 `plan_id@计划入睡的本地日期`。
- `due_at_utc` 是首次达到机会条件的时刻，不是医学意义上的伤害判定。
- `estimated_work_ms` 始终是「电脑活动的估计」；`actual_sitting_ms`、`actual_screen_gaze_ms` 恒为 `null`。
- `offer_eligible: false` 时 `suppress_reasons` 给出稳定理由码。`evaluate` 返回完整的到期集合，被抑制的也在里面。
- `display`：原型模式下 `basis` 是 `prototype_synthetic`；release 模式已获批准是 `release_approved`；release 未获批准时 `medical_numbers` 为 `null`，只有用户自己设的偏好。

理由码（稳定枚举）：`WORK_PROXY_INTERVAL_REACHED`、`WORK_PROXY_SINCE_OFFSCREEN_REACHED`、`HYDRATION_CHECK_DUE`、`SLEEP_PLAN_WINDOW_OPEN`。

抑制理由（稳定枚举）：

| 理由码 | 含义 |
|---|---|
| `SESSION_NOT_ACTIVE` | 会话未开始或已结束 |
| `PAUSED` | 用户暂停 |
| `CONSENT_WORK_PROXY_MISSING` | 没有工作代理授权 |
| `APPLICABILITY_UNCONFIRMED` | 适用性条件未确认（`applicability_unmet` 给出是哪几条） |
| `SAFETY_FLUID_RESTRICTION` | 用户标明有医嘱限液；优先于其他一切 |
| `FOCUS_QUIET_ACTIVE` | 专注或安静中：到期，但暂不主动展示 |
| `HIDDEN_NOTIFICATIONS_DISALLOWED` | 桌宠隐藏且用户未允许通知 |
| `SNOOZED_NOT_BEFORE` | 用户推迟的时间还没到 |
| `ALREADY_OFFERED` | 这一个 episode 正在展示中 |
| `CLINICAL_REVIEW_PENDING` | release 模式、规则未获批准、触发参数又是默认值 |
| `RULE_DISABLED` | 只出现在饮水参考量视图里：规则没有开启 |
| `CROSS_ZONE_DUPLICATE_GUARD` | 换时区后距上一次处置不足防重复窗口 |
| `WALL_CLOCK_UNTRUSTED` | 本会话内墙钟回退过 |
| `PLAN_UNRESOLVABLE` | 计划或时区无法解析 |

## 7. 调度回执与状态机

单条介入：`offered → accepted → timer_running → timer_finished`；`offered / accepted / timer_finished → snoozed`；进行中的任一状态可到 `skipped`、`dismissed`、`cancelled`；`offered / snoozed` 可到 `expired`。接受行动回执后是 `confirmed`。不合法的转换一律拒绝（`INVALID_TRANSITION`、`UNKNOWN_INTERVENTION`），状态不变。

- `timer_finished` 只是定时到点；`confirmed` 只来自 `ACTION_REPORTED`。
- 推迟（`SNOOZED`）之后，到了时间可以再次 `OFFERED`——同一个 episode，一个新的 intervention id。
- 跳过、关闭之后，要再攒满一个完整间隔的**新**工作预算才会出现下一个 episode；已知的暴露估计不清零。
- 一个 intervention 可以带多个候选，各规则的 episode 分别跟踪（合并本身是 Phase 04 的事）。

Phase 02 把每条规则的状态记为：`idle`、`due`、`offered`、`accepted`、`timer_running`、`timer_finished`、`snoozed`、`confirmed`、`skipped`、`dismissed`、`expired`、`cancelled`。

## 8. 相对交付包的工程调整

1. `reduce` 多了第四个参数 `{ calendarResolver }`。日历规则在 `OFFERED`、`ACTION_REPORTED` 时要换算本地窗口，没有 resolver 就无法判断。
2. `reduce` 的返回值多了 `accepted` 与 `effects`。`effects` 是引擎交给调用方的存储意图（`history_append`、`history_clear`），只有用户开启历史记录后才会出现 `history_append`。
3. 被处置的日历 occurrence 不再出现在候选集合里（交付包的写法是返回并标抑制）。这样 Phase 04 不会把它当成可选候选。
4. `HISTORY_DELETED` 的 `all` 另外清空会话累计的代理时长，并让已处理事件的 ID 只留哈希墓碑，防止旧事件重放把删掉的内容建回来。
5. 诊断码是稳定的大写枚举（见 `src/health/contract.cjs` 与各模块），文案层只解释码，不编造事实。

## 9. 模拟消费端

`test/health/helpers.cjs` 里的 `createHarness()` 就是交付包要求的「最小模拟消费端」：它用虚拟时钟产生合成事件，冒充 Phase 04 发调度回执，冒充用户发自报行动。它不是真实调度器，也不是真实用户。

## 10. 交给 Phase 03 / 04 / 05

- **Phase 03（Context Engine）**：把各平台的真实信号翻译成本契约的事件。必须保证区间连续、有界、顺序合法；必须实测锁屏、睡眠、唤醒、无输入阈值与时钟异常；不得把活跃或不活跃等同于盯屏、离屏或久坐。详见 `PHASE03-HANDOFF.md`。
- **Phase 04（调度）**：读取 `evaluate` 的完整候选集合，按 5 分钟合并窗口、推迟、冷却做选择，最多一条非模态主动提醒；回执 ID 幂等；尊重保护模式；LLM 只能建议时机和表达。
- **Phase 05（界面与存储）**：接入 `effects` 与存储端口；旧原型兼容、迁移通知、数据删除与真机验证。
