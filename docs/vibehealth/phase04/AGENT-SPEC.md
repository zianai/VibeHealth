# VibeHealth · Companion Agent 工程规格（AGENT-SPEC）

| 项 | 内容 |
|---|---|
| 版本 | v1.0.0-draft · 落地版 1（2026-12-04）。按交付包 `01-AGENT-SPEC.md`、`02-INTERFACE-CONTRACT.md` 落地 |
| 状态 | **已实现，已测试（合成 + 引擎级联调）**。没有接入任何运行入口；没有做真实平台、真实界面、可用性、临床或生产验证。所有时长都是 UX 候选，没有一个是医学阈值 |
| 代码 | `src/companion/`（13 个 CommonJS 模块 + 3 个合成适配器 + 2 份 JSON 种子），约 3,250 行 |
| 测试 | `test/companion/`（7 个测试文件 + 装置 + 场景夹具），75 条，全部通过 |
| 配套 | [ADR-INTERFACE-DIFFERENCES.md](ADR-INTERFACE-DIFFERENCES.md) · [ACCEPTANCE.md](ACCEPTANCE.md) · [TEST-LOG.md](TEST-LOG.md) · [PHASE05-HANDOFF.md](PHASE05-HANDOFF.md) · [package/](package/)（交付包原样副本） |

## 1. 它做什么，不做什么

Companion Agent 坐在 Health Engine 与 Context Engine 的下游，只回答一个问题：**此刻要不要提、提哪一条、怎么提**。

它做：

- 从 Health 给出的当前候选里规划一条介入：准入、排序、防饥饿、合并。
- 管住节奏：启动冷却、流程间冷却、滚动一小时内最多三次自动展示、单槽。
- 管住一条介入的一生：预留、可见确认、接受、计时、推迟、跳过、关闭、过期、取消。
- 只在界面**真的显示出来之后**才向 Health 发 `OFFERED`；之后的每种处置都如实回执。
- 给出安全文案、行为确认表、会话内的偏好，以及一个默认关闭的合成模型建议端口。

它不做：

- 不生成、不改写、不推算任何医学候选。候选只来自 Health。
- 不决定规则是否合格。它只在上游的结论之上收紧。
- 不把接受、计时到点、跳过、关闭、无响应当作行为完成。行为只来自用户的明确确认。
- 不读取工作内容、键盘内容、截图。不持久化任何东西。
- 不接真实模型、真实 Coding Agent、云或账号。
- 不接入桌宠的启动路径，不改 `electron/`、`src/scheduler.cjs`、`src/health`、`src/context`。

## 2. 模块地图

| 文件 | 职责 | 主要导出 |
|---|---|---|
| `policy.cjs` | 校验策略种子、解析覆盖值。被放松过的种子整份拒绝 | `validatePolicy` `resolvePolicy` `snoozeDuration` |
| `admission.cjs` | 上下文闸门与单条候选的准入，给出原因码 | `evaluateContextGate` `evaluateCandidate` `liveTaskHint` `HOLD_REASONS` |
| `merge.cjs` | 全序排序与合并（最多一个主行动加两个附加） | `rankCandidates` `buildBundle` `bundleKey` |
| `planner.cjs` | 机会规划：过滤、查冲突、排序、组束 | `planProposal` |
| `budget.cjs` | 启动冷却、流程冷却、滚动预算 | `createBudget` `budgetVerdict` `noteAutoAck` `noteFlowEnd` |
| `reducer.cjs` | 纯状态机：从预留到收尾的每一步 | `createScheduler` `reduceScheduler` |
| `templates.cjs` | 模板词典的载入校验、选文案、计时选项、确认表、`CompanionView` | `createTemplateRegistry` `pickOfferTemplate` `buildCompanionView` `timerOptionsFor` `reportSheetFor` |
| `preferences.cjs` | 偏好记录的校验与解析（显式设置 > 已确认的建议 > 默认） | `validatePreferenceRecord` `resolvePreferences` |
| `feedback.cjs` | 「太打扰了」反馈与建议（纯 reducer） | `createFeedbackState` `reduceFeedback` |
| `model-advice.cjs` | 模型建议的请求构造与严格校验 | `buildAdviceRequest` `validateAdviceResponse` `applyTimingHint` |
| `bridge.cjs` | 共享事件写入器与两个端口适配器 | `createSharedEventWriter` `createHealthPortAdapter` `createContextPortAdapter` |
| `controller.cjs` | 把状态机接到端口上：串行邮箱、一个计时器、效果执行、用户操作 | `createCompanionController` |
| `index.cjs` | 公开接口；两份 JSON 种子只在这里读入 | `loadSeeds` 及以上全部 |
| `adapters/fake-presenter.cjs` | 合成呈现层（仅测试与仿真） | `createFakePresenter` |
| `adapters/fake-model.cjs` | 合成模型端口（仅测试与仿真） | `createFakeModel` |
| `adapters/memory-preferences.cjs` | 内存偏好端口（本期唯一的实现） | `createMemoryPreferences` |
| `data/scheduler-policy.json` | 策略种子，与交付包逐字节一致 | — |
| `data/templates.json` | 14 条安全文案与禁用词表 | — |

不变量（由 `test/companion/purity.test.cjs` 守着）：核心模块不 require `electron`、`fs`、`http` 等任何 touching 机器或网络的模块；不读 `Date.now`、不掷骰子；字符串字面量里没有非 ASCII 字符（字体子集约束），面向用户的中文只来自 JSON；`reduceScheduler` 不修改传入的状态，同一串事件给出同一结果，被丢弃的事件返回同一个引用。

## 3. 一条介入的一生

```
IDLE ──预留──▶ RESERVED ──可见确认──▶ VISIBLE ──接受──▶ ACCEPTED ──开始计时──▶ TIMER_RUNNING ──到点──▶ TIMER_FINISHED
                  │                      │                     │                                      │
                  │ 确认超时 / 拒绝       │ 过期 45s             │ 无回应 45s                            │ 用户确认行为
                  ▼                      ▼                     ▼                                      ▼
                CLOSED                 EXPIRED              CLOSED（CANCELLED no_response）        CONFIRMED

推迟（可见 / 已接受 / 计时结束后）──▶ SNOOZED      跳过 / 关闭 ──▶ SKIPPED / DISMISSED
失效（暂停、锁屏、撤权、安静 / 专注、候选被撤回、上游自行收尾、停止、换观测段、计时不可信）──▶ CANCELLED
```

谁在哪一步发什么：

| 步骤 | 发给上游的回执 | 来源 | 说明 |
|---|---|---|---|
| 预留 | **无** | — | 只冻结候选、会话、修订号、令牌、渠道。上游此刻不知道这条介入 |
| 可见确认 `shown: true` | `OFFERED` | prototype：`synthetic`；release：`scheduler` | 唯一生成 `OFFERED` 的地方。自动展示在此刻计入预算 |
| 可见确认 `shown: false`、超时 2000ms、呈现抛错 | 无 | — | 按「没有显示」收尾。不占预算，不占 episode；自动展示的同一集不再自动重试 |
| 接受 | `ACCEPTED` | 同上 | 响应窗口从这里重新计时 45 秒 |
| 开始计时 | `ACCEPTED`（若尚未）+ `TIMER_STARTED` | 同上 | 时长只能来自已批准或用户自设的参数 |
| 停止计时 / 到点 | `TIMER_FINISHED` | 同上 | 只是计时到了。不生成任何行动回执 |
| 推迟 | `SNOOZED` | 同上 | 只改下一次展示的时机，不动暴露预算 |
| 跳过 / 关闭 | `SKIPPED` / `DISMISSED`（`scope` 为 `offer` 或 `today`） | 同上 | 这一集就此关闭，不再主动展示 |
| 无回应 | `EXPIRED`（可见时）或 `CANCELLED`（更晚的状态，理由 `no_response`） | 同上 | 无回应是未知，不是未完成 |
| 失效 | `CANCELLED`（理由是原因码） | 同上 | 上游已经自己收尾过（暂停、锁屏、撤权都会）就不补发注定被拒的回执 |
| 用户确认行为 | `ACTION_REPORTED` | `user_self_report` | 走另一条路，见 §8 |

回调必须对得上当前介入的令牌；对不上的旧回调一律丢弃，不发任何回执。会话结束后的回执在本地拒绝，不重开会话。

## 4. 准入：什么时候不展示

上下文闸门先看，再看单条候选。所有原因码都在 `HOLD_REASONS` 里，文案层只能解释这些码。

**关门（任何展示都不行，包括用户主动打开）**：已停止；下游回绝后尚未 resync；Health 或 Context 端口不可用 / 快照过期；会话未激活；观测已停（快照是旧的）；模式不一致；时钟无效；候选闸门关闭；锁屏、休眠、登录失效；设备状态未知；暂停；下游失败；旧版 quiet / hidden 迁移门（未经用户重新确认，保留暂停语义）。

**只压自动展示**：安静或专注。解除之后不补发已被撤回的那一条。

**渠道**：桌宠可见就用桌宠；隐藏时只有通知已授权才走托盘，否则不展示。永远只有一个渠道。

**单条候选**：上游说不可展示就不展示；`reference_only` 不进计划；模式不匹配或 release 下的合成候选一律拒绝；release 下未获批准的规则，只有触发参数是用户自己设的才可展示（纵深防御，上游的发布门禁照常生效）；日历规则要求控制路径同步、且这一刻是上游校验过的 occurrence；工作代理类规则要求工作窗口开着、同意在、且**不在无输入不确定期间**；账本里已关闭的 episode、推迟尚未到期的、推迟次数用完的、投递失败未 resync 的都不展示。

**任务提示只影响文案，不参与准入**。它不能降低任何门槛。真实的任务提示尚未获准使用：release 下一律当作没有；prototype 只认 Context 给出的合成提示，且只在 `running` 时把文案换成合成的「任务机会」。

**睡前计划不走工作代理**：无输入不确定期间仍然可以提醒；锁屏、设备状态未知时不行。

## 5. 规划：排序、防饥饿、合并

排序是全序，与输入顺序无关（720 种排列都给出同一序列）：

1. 日历规则（窗口内的睡前计划）最先。
2. 其余里等待已满 10 分钟的先，其中最早开始等待的优先。
3. 再次按固定优先级：较长离屏休息、短离屏休息、起身活动、远眺、饮水。
4. 同级先到期者先；最后按规则 ID、候选 ID。

「等待」从候选第一次通过全部准入、却因为预算、冷却或单槽而排不上的那一刻算。被暂停、安静 / 专注、锁屏或候选自身不合格挡住的时间不算。越级不越过任何门槛。

合并只看**此刻已经到期**的候选：

- 兼容的休息类规则（较长离屏、短离屏、起身活动、远眺），到期时间相差不超过 5 分钟就并成一条。
- 一条介入最多一个主行动加两个附加候选。多出来的留在上游，下一次重新评估。
- 饮水默认独立。只有用户明确选择后，才作为附加提示挂到主行动是起身活动或离屏休息的介入上；只给一行文案，不带任何剂量。
- 睡前计划永远独占。
- 不推算未来到期，不等待。到期时间缺失时按不可合并处理。
- 同一规则出现多个 episode 时不猜哪个是权威，整条规则暂不展示。
- 预留之后再到期的候选不会附加到既有预留上。

## 6. 预算与冷却

| 项 | 默认 | 说明 |
|---|---|---|
| 启动冷却 | 5 分钟 | 新进程的头 5 分钟不做自动展示；重启不重放任何东西 |
| 流程间冷却 | 5 分钟 | 一次自动流程收尾之后开始 |
| 滚动预算 | 60 分钟内最多 3 次 | 记的是真正显示出来过的自动展示；恰好在窗口边界上的那一次已经滑出窗口 |
| 单槽 | 1 条活动介入 + 1 个计时 | 同时只有一个渠道、一个计时器 |
| 推迟重试 | 每 episode 最多 1 次自动重试 | 再一次推迟之后不再自动打扰这一集 |

预算是同一进程内的账，不因换观测段、锁屏、暂停而清零。用户主动打开的介入不走这份预算，也不计入。手动打开不受冷却与预算限制，但受全部硬门闩限制；全部规则都关着时连通用邀请也不发。

## 7. 回执与序号链

Health 把跳号记成「不确定」并打断连续性，所以调度回执必须和 Context 的信号排在同一条序号链上。`bridge.cjs` 的共享写入器为此存在：一个 Health 状态、一套串行 reduce、两扇门。

- `push()`：Context 的门。信号类事件照旧进来，回执照旧被拒（CE41 不变）。
- `submit()`：调度与用户行动的门。只收交付包列出的种类与来源：生命周期回执（`scheduler`，prototype 下也可用 `synthetic`）、`ACTION_REPORTED`（`user_self_report`）、控制事件（`user_control`）。会话结束后一律拒绝，不重开会话。
- 写入器与 Context 控制器共用同一个 ID 工厂，事件 ID 不重复。
- 模型与呈现层拿不到这扇门：它们只能通过控制器的效果间接到达。

`OFFERED` 被下游回绝时：撤回展示，封锁自动展示，直到显式 `resync()`。封锁不因换观测段而解除。后续回执被拒同样封锁。resync 同时解除投递失败留下的「不再自动重试」——它是一次有意的、新的条件。

## 8. 行为确认

计时到点之后视图换成一句中性的「计时结束」，并给出**被提议行动的确认表**。用户自己填，控制器只收表里的字段：

| 被提议的行动 | 可确认的属性 | 明确列出的替代行动 |
|---|---|---|
| 远眺 | 是否看了远处、时长 | — |
| 起身活动 | 时长、是否离屏、是否明确选了替代行动 | 站立、伸展、其他活动 |
| 离屏休息 | 是否离屏、时长 | — |
| 较长眼休息 | 是否眼休息、时长、是否离屏 | — |
| 喝水 | 体积、记录口径 | — |
| 睡前收尾 | — | — |

- 没填的属性保持未知（`null`），不是 0，也不是计时器的时长。关闭提示不产生饮水报告。
- 回执自动关联当前介入。没有当前被提议的行动时，不收。
- 同一 `action_id` 的重试：内容相同则幂等、不重复提交；不同则视为冲突。
- 无效值（负体积、未知属性、枚举之外）在本地拒绝，不送上游。上游没收下时如实返回「没保存」，不显示为已记录。
- 暂停或会话已结束时不收集，也不重开会话。
- 带关联的确认被上游收下后，介入收尾为 `CONFIRMED`。

## 9. 文案与解释

- 14 条模板，全部是交付包词典的原文，一条不多。载入时逐条过白名单：出现指责词、事实断言词或任何数字（含全角）就整份拒绝。风格选择的机制实现了，但没有未经审核的变体。
- 合并的介入：起身活动 + 远眺用「成对」模板；其他兼容休息用「相关休息」模板；附加的饮水另给一行。
- 跳过与推迟各有一句中性的回应；关闭没有。
- 医学数字与来源**只经 Health 的 `explain`**。控制器原样转交，不增删任何字段；release 下未获批准时，上游自己扣住数字与断言。
- 没有评分、连续打卡、风险判定或羞辱。

## 10. 偏好、反馈与隐私

- 偏好优先级：用户显式设置 > 用户确认过的建议 > 默认值。本期只有两个交互偏好：推迟时长、饮水是否并入活动提醒；另有渠道开关与语气位。
- 跳过、关闭、过期、无响应、计时结束都不是偏好证据，没有任何入口接收它们。
- 「太打扰了」反馈累计三次后，最多生成一条建议（把被反馈最多的规则的间隔在产品范围内加一半），每会话最多给出一次，只在用户自己打开设置时出现。用户确认之后才写入偏好，并作为一次显式的设置变更送上游。规则参数只能由用户显式修改，且只对已经开着的规则生效。
- 偏好持久化与历史持久化各自需要单独授权，默认都关。没有授权时不导出任何东西。
- 删除历史会连带清掉派生的建议，并经控制路径送上游；全部删除会清空偏好与账本，并让上游进入暂停。

## 11. 模型建议（只有合成实现）

默认关闭，而且只在 prototype 下生效。

- 只接受自报 `synthetic: true` 的端口；release 下即使打开开关也不调用。
- 请求只有固定的八个键：粗粒度上下文（设备状态的四个档位）、候选的行动类别、白名单文案、允许的时机提示。没有工作内容、输入内容、身份、历史或候选 ID。
- 回复只能从白名单里挑一条文案。多一个键、超过 2KB、枚举之外、对不上请求或快照版本，一律作废。
- 1500ms 内没有合格回复就走确定性方案。同一束候选只问一次，不重试。
- 时机提示不产生任何延迟。
- 撤权、换观测段、停止、介入失效都会作废未决的请求；迟到的回复只记一笔。

它不代表已经决定接入真实模型。

## 12. 视图模型（给 Phase 05）

`controller.view()` 返回一份冻结的 `CompanionView`，`state` 有四种：

| `state` | 何时 | 专有字段 |
|---|---|---|
| `OFFER` | 有一条介入（自动或手动打开） | `intervention_id` `reservation_token` `session_id` `generation` `channel` `kind` `template_id` `text` `secondary_template_id` `secondary_text` `candidate_ids` `primary_candidate_id` `reason_codes` `allowed_actions` `timer_options_ms` `timer` `timer_stopped_early` `report_sheet` `why_available` `created_monotonic_ms` |
| `MANUAL` | 用户主动打开、没有合适候选 | `reservation_token` `channel` `template_id` `text` `why_available`（false）`opened_at_ms` |
| `ACK` | 刚推迟或跳过 | `template_id` `text` `intervention_id` `resume_at_ms` `at_ms` |
| `EMPTY` | 其余 | `status` 为 `IDLE` / `STOPPED` / `SUPPRESSED` |

共有字段：`schema_version` `state` `status` `mode` `synthetic`。视图只复述状态机里已有的东西，不补充任何事实。`allowed_actions` 是 `accept` / `snooze` / `skip` / `why`，有可用时长时另有 `start_timer`。release 下永不渲染只属于合成测试的模板。

## 13. 怎么接

```js
const companion = require('./src/companion/index.cjs')
const seeds = companion.loadSeeds()                      // { ok, policy, templates }；不合格则 fail closed
const writer = companion.createSharedEventWriter({ registry, clock, idFactory, calendarResolver, config })

const ctx = createContextController({
  adapter, clock, idFactory, healthPort: writer,          // Context 的信号也从这扇门进
  onSnapshot: () => controller.reconcile(),               // 快照一变就对账
})

const controller = companion.createCompanionController({
  healthPort: companion.createHealthPortAdapter(writer),
  contextPort: companion.createContextPortAdapter({ read: () => ctx.snapshot(), clock }),
  presenter,                                              // { reserveAndShow(view, token, gateCheck), hide(token, reason) }
  timerPort, clock, preferencesPort, modelPort: null,
  policy: seeds.policy, templates: seeds.templates, mode: 'prototype',
})
```

控制器对外：

| 调用 | 用途 |
|---|---|
| `reconcile()` | 宿主在快照变化、恢复、设置变更后调用；多余的调用会合并 |
| `presenterAck({ token, session_id, intervention_id, channel, shown, monotonic_ms })` | 呈现层的可见确认 |
| `handleUserAction(action)` | `accept` `snooze` `skip` `dismiss` `start_timer` `cancel_timer` `why` `manual_open` `manual_close` `report` `feedback` `open_settings` `preference_set` `preference_review` `apply_setting` `preference_clear` `preference_export` `resync` |
| `stop(reason)` | 先关门再收尾；之后到达的任何回调都会被丢弃 |
| `explain(candidateId)` `view()` `getState()` `diagnostics()` `stats()` | 只读 |

所有输入（快照变化、可见确认、用户操作、计时到点）进同一个串行邮箱依次处理；全程只有一个计时器。呈现层在真正显示之前调用 `gateCheck(token)` 再过一次闸门。

## 14. 怎么跑

```bash
npm run test:companion    # 75 条，虚拟时间，不需要 Electron
npm test                  # 全量 314 条
npm run sim:companion     # 合成仿真：打印一段虚拟时间线上的行为
```

## 15. 没有做的东西

真实操作系统探测、真实界面与真实的展示确认、真实模型、真实 Coding Agent、偏好与历史的持久化、可用性测试、医学审核、跨平台验证、桌宠启动路径的切换。逐项状态见 [ACCEPTANCE.md](ACCEPTANCE.md)，Phase 05 要接的见 [PHASE05-HANDOFF.md](PHASE05-HANDOFF.md)。
