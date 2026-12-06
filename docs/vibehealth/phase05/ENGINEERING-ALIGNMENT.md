# Phase 05A — 工程基线对齐

这份对照把六个视图的设计对到仓库里**真实的接口、数据和约束**上，并列出对不上的地方。Phase 05B 实施时以这里列出的接口形状为准；所有字段名都来自当前代码，不是推测。

## 1. 应用的现状（已核实）

| 项 | 现状 |
|---|---|
| 运行入口 | `electron/main.cjs` 只加载 `src/scheduler.cjs`（旧的提醒计时）、`src/sprite.js`、`electron/figure.cjs`、`electron/icon.cjs`。**没有**加载 `src/health`、`src/context`、`src/companion` |
| 窗口 | 桌宠 300×360、右键面板 260×334、设置 520×800（最小 400×560）。没有主窗口 |
| 预加载 | `electron/preload.cjs` 给三扇窗口暴露同一组 17 个方法，没有按窗口区分 |
| 安全 | 没有 CSP，没有 `will-navigate` 处理，没有 `setWindowOpenHandler`（基线审计 HARD-01） |
| 托盘菜单 | 出来一下 / 先躲起来 · 安静一会儿 / 结束安静 · 设置 · 退出 |
| 系统信号 | 没有 `powerMonitor`：锁屏、休眠、唤醒都收不到 |
| 本地文件 | `%AppData%/VibeHealth/state.json`，形状 `{ settings, runtime }`；没有版本号，不是原子写，读不出时整体回默认 |
| Electron | 45.6.1（T-011 升级，`package.json` 的改动未提交）。`npm run selftest` 在这个版本上连跑三次都通过（`ok: true`，23 条记录） |

## 2. 各引擎的实际状态

| 模块 | 代码 | 状态 | 是否在运行路径上 |
|---|---|---|---|
| 旧调度器 | `src/scheduler.cjs` | 现行 | **在用** |
| Health Engine（Phase 02） | `src/health/` | 门禁 G21–G26 已签收（PC-09）；医学复核未完成 | 否 |
| Context Engine（Phase 03） | `src/context/` | 合成测试通过；G31–G37 **没有**签收，G35 真实平台没有通过 | 否 |
| Companion Agent（Phase 04） | `src/companion/`（未提交） | `awaiting-human-review`；G47 BLOCKED | 否 |

所以「不假设 Phase 04 Companion Agent 已经完成」这句话的准确含义是：代码在工作区里、接口可以对照，但它没有被人审过，也没有接入运行路径。Phase 05B 可以按它的接口形状做适配层，但不能对用户说「Agent 已可用」。

## 3. 界面要消费的接口

### 3.1 Context 快照

`getContextSnapshot(state)` 返回：

| 字段 | 含义 | 界面怎么用 |
|---|---|---|
| `device_state` | `ACTIVE_ESTIMATE` / `INACTIVITY_UNCERTAIN` / `LOCKED_OR_SUSPENDED` / `UNKNOWN` | 决定状态文案 |
| `state_source`、`state_quality` | 这个判断从哪来、质量如何 | 「估计 / 观测 / 未知」标签 |
| `consent` | `{ work_proxy, history_opt_in, notifications }` | 没有工作代理授权时，Today 显示「未开启电脑活动估计」并给手动模式的入口 |
| `modes` | `{ quiet, focus, pause, hidden }` | 面板和设置里的模式开关；四个是独立布尔值 |
| `work_window` | 工作窗口是否开着 | 饮水检查的前提之一 |
| `estimated_work_ms` | 电脑活动估计；被阻断时是 `null` | 只能叫「电脑活动估计」，不能叫久坐或用眼 |
| `bounded_unknown_ms`、`gap_count`、`coverage_ratio`、`coverage_denominator_ms` | 有多少时间无法判断 | 覆盖率的分母和未知量必须一起给 |
| `manual_work_remaining_ms` | 手动工作时段还剩多久 | 「手动工作时段」标记 |
| `actual_sitting_ms`、`actual_screen_gaze_ms`、`actual_drink_ml`、`actual_sleep_ms` | **恒为 `null`** | 永远显示「未记录」，不推算 |
| `blockers`、`reason_codes`、`presentation_suppressed`、`candidate_gate` | 为什么现在不展示 | 「为什么现在没有提醒」的解释只能从这里取 |
| `fallback` | 没有平台信号时是 `'manual'` | 引导到手动模式 |
| `legacy_gate` | `{ quiet_pauses_timing, hidden_pauses_timing, accepted_new_semantics }` | 老用户的「安静 / 躲起来仍然暂停计时」状态 |

### 3.2 Health：候选、解释与发布门禁

`evaluate(state, registry, clock, calendarResolver)` 返回全部到期的候选，**被抑制的也在里面**，只是 `offer_eligible: false` 并带 `suppress_reasons`。每个候选有：

- 标识：`id`、`rule_id`、`rule_version`、`registry_version`、`ruleset_version`、`episode`
- 时间：`due_at_utc`、`window`（日历规则才有）
- 缘由：`trigger_basis`、`reason_code`
- 性质：`quality`（恒为 `'inferred'`）、`estimated_work_ms`、`actual_*`（恒为 `null`）
- 行动：`proposal_action`、`merge_family`
- 参数：`parameters`、`display`
- 门禁：`offer_eligible`、`suppress_reasons`、`applicability_unmet`、`clinical_review_status`、`release_approved`、`mode`、`synthetic`

`explain(candidate, registry)` 返回规则、参数来源、证据记录和四个 `notice_codes`。**没有批准时，医学断言原文（`supports_claim`）和限制（`limitations`）是 `null`**，并附 `CLAIMS_WITHHELD_PENDING_CLINICAL_REVIEW`。

发布门禁的规则：

| 条件 | 结果 |
|---|---|
| release，规则已批准 | 医学数字可见 |
| release，未批准，触发参数是用户自己设的 | 数字作为「你的设置」可见；规则照常运行 |
| release，未批准，触发参数是产品默认 | 候选带 `CLINICAL_REVIEW_PENDING`，**不可展示**；参数值置空，只留单位与来源类型 |

现在 7 条规则全部是「未批准」，而且默认全部关闭。也就是说在新安装、用户没有改过任何间隔的情况下，release 模式**不会主动发出任何一条**用默认间隔的提醒。

### 3.3 Companion：给呈现层的视图

呈现层要实现两个方法：`reserveAndShow(view, token, gateCheck)` 和 `hide(token, reason)`；可选 `bind(onAck)`。`gateCheck` 必须在真正显示之前调用一次——从预留到显示之间候选可能已经被上游撤回。

`buildCompanionView(state, registry)` 给出的 `view.state` 有四种：

| 状态 | 什么时候 | 带什么 |
|---|---|---|
| `OFFER` | 有一次邀请（自动的或手动的）；`status` 是 `RESERVED` / `VISIBLE` / `ACCEPTED` / `TIMER_RUNNING` / `TIMER_FINISHED` | `text`、`secondary_text`、`allowed_actions`、`timer_options_ms`、`timer`、`reason_codes`、`candidate_ids`、`primary_candidate_id`、`channel`、`kind`、`intervention_id`、`reservation_token`；计时结束后换成「计时结束」并带 `report_sheet` |
| `MANUAL` | 用户主动打开桌宠的对话入口 | `text`、`candidate_ids: []`、`allowed_actions: []`、`why_available: false` |
| `ACK` | 稍后 / 这次先不用之后的一句回执 | `text`、`intervention_id`、`resume_at_ms` |
| `EMPTY` | 其余时候；`status` 是 `IDLE` / `STOPPED` / `SUPPRESSED` | 只有状态 |

要点：

- **`text` 永远是白名单模板里的一条。** 呈现层不写文案、不改文案。
- `allowed_actions` 是 `accept`、`snooze`、`skip`、`why`，有计时选项时加 `start_timer`。按钮只能从这里来。
- 计时结束后的 `report_sheet` 是「被提议行动的确认表」：用户填了什么算什么，没填的保持未知。
- 会话内的偏好键只有五个：`tone`、`channels.pet`、`channels.tray`、`snooze_ms`、`hydration_merge_opt_in`。规则参数走另一条路（`SETTINGS_CHANGED`）。

### 3.4 设置迁移

`migrateLegacySettings(legacyState)` 是纯函数，不读写文件。输出：

| 字段 | 内容 |
|---|---|
| `config.rules` | 只有 R01、R02、R04：`{ enabled, overrides }`；R02 另有 `alternative_selected: false` |
| `config.applicability` | `adult_general`、`movement_appropriate`、`fluid_restriction` 全为 `null`；`reference_conditions_confirmed: false` |
| `config.sleep_plan` | `null` |
| `config.work_window` | `false` |
| `consent` | 三项全为 `false` |
| `modes` | `pause` 取旧 `quiet || hidden`；其余 `false` |
| `legacy.bedtime_reminder` | `{ enabled, local_time, semantic: 'legacy_reminder_time_after_which_to_remind' }`，或 `null` |
| `legacy.quiet_pauses_timing`、`hidden_pauses_timing` | 都是 `true` |
| `legacy.carried` | `sound`、`openAtLogin`、`position` |
| `needs_confirmation` | `work_proxy_consent`、`adult_general_applicability`、`quiet_and_hidden_semantics`、`sleep_plan`；R02 开着时加 `movement_appropriate`；R04 开着时加 `fluid_restriction`、`work_window` |
| `diagnostics` | `LEGACY_VALUE_INVALID`、`LEGACY_STATE_NOT_OBJECT`、`LEGACY_SETTINGS_MISSING`、`LEGACY_RUNTIME_TIMERS_NOT_BACKFILLED` |
| `history` | 恒为空 |

`needs_confirmation` 就是「老用户升级引导」要问的清单，引擎已经定好了。界面照着呈现，不自己另编一套。

## 4. 原型对不上接口的地方

| # | 原型 | 真实接口 | Phase 05B 要做的 |
|---|---|---|---|
| 1 | 节奏页 4 条规则（眼睛、活动、饮水、睡前） | 7 条：R01 远眺、R02 活动间歇、R03 短离屏、R03 较长离屏、R04 饮水检查、R05 饮水参考量、R06 睡前收尾；另有 4 项适用性确认和工作窗口 | 补全规则清单，或明确只暴露一部分（D19） |
| 2 | 节奏页写「已启用 · 按你的设置」 | release 下默认间隔的规则被 `CLINICAL_REVIEW_PENDING` 抑制 | 要有「已启用，但复核完成前不会主动提醒」的状态（D19） |
| 3 | 面板只有三个动作 | 现行面板有设置、先躲起来、退出；托盘也有 | 决定三项动作去留（D11） |
| 4 | Today 写「下一次检查」「等待合适时机」 | 没有这两个字段；有 `due_at_utc`、`offer_eligible`、`suppress_reasons` | 状态文字从这三个字段映射 |
| 5 | 气泡写死一句话和三个按钮 | `text` 来自模板；`allowed_actions` 里有 `why` 和 `start_timer` | 加「为什么」入口；按钮随 `allowed_actions` 变 |
| 6 | 没有计时结束后的确认表 | `TIMER_FINISHED` 后有 `report_sheet` | 设计确认表（PD-04 仍待定） |
| 7 | 没有手动模式 | `MANUAL` 视图、手动工作时段、`fallback: 'manual'` | 设计「我在工作」「我要休息」的手动入口（PD-18 已定要做）；补上「没有到期候选时用户主动休息」的计时与确认表（§6 第 9 条） |
| 8 | 没有回执 | `ACK` 视图（稍后 / 这次先不用之后的一句） | 复用现有气泡 |
| 9 | 设置页六个子页签，只有第一个有内容 | 设置模型见 §5 | 其余五个按真实字段设计 |
| 10 | 「模型与记忆」页签 | 没有真实模型；只有合成建议端口，release 下不调用 | 隐藏，或标「尚未启用」且不放任何开关（D26） |

## 5. 设置页的真实字段

| 子页 | 有对应的字段 | 没有对应物 |
|---|---|---|
| 常规 | `sound`、`openAtLogin`、`position` | 无 |
| 提醒 | `rules[R01…R06]`、`applicability`、`sleep_plan`、`legacy.bedtime_reminder`、`snooze_ms`、`hydration_merge_opt_in`、`tone`、`channels.pet`、`channels.tray` | 节奏预设的参数值（PD-10 未定） |
| 工作与专注 | `consent.work_proxy`、`work_window`、手动工作时段、`modes`、`legacy_gate` | 专注模式的时长设置（引擎里 `focus` 是布尔值） |
| 隐私与数据 | `consent.history_opt_in`、`consent.notifications`、历史的清除与导出 | 保留期与导出格式（PD-12 未定） |
| 外观与可访问性 | 无 | 全部是新的。减少动态效果应跟随系统，不需要设置项 |
| 模型与记忆 | `preference_persistence_opt_in`（默认关） | 没有真实模型 |

## 6. 工程缺口

这些不是设计问题，是 Phase 05B 之前或之中必须补的工程项。

1. **旧的睡前提醒没有规则承载。** 迁移把旧的「23:00，到点之后提醒」原样保留在 `legacy.bedtime_reminder`，但 7 条规则里没有一条读它。界面上它要么继续作为「你的旧提醒」由主进程自己计时，要么引导用户改填计划入睡时间。这是产品决定（D20）。
2. **外部链接之前的加固。** Evidence 页要打开原始来源的链接。在那之前必须有 CSP、`will-navigate` 和 `setWindowOpenHandler`，并把 preload 按窗口拆开——现在设置页和桌宠窗口都能调 `quit`。
3. **文件迁移的实际执行。** 备份、原子写、坏数据的处理都没有做（PD-09 把它留给 Phase 05）。
4. **两套调度器。** 接入 companion 的同一次改动里要停掉旧 `scheduler.cjs` 的提醒计时（PC-14）。
5. **锁屏与休眠。** 没有 `powerMonitor`；Windows 上只观测到空闲态，锁屏、休眠、唤醒都没有证据（G35）。
6. **任务线索。** `task_hint` 只接受合成来源；真实的工作内容线索被策略禁止（`live_task_hint_allowed: false`）。
7. **字体子集。** 原型气泡那几句话有 3 个字不在子集里。
8. **真人手感要重验。** T-004 的穿透与命中依赖 Electron 的内部行为，记录里写明「换 Electron 大版本要重验」。`selftest` 在 45.6.1 上通过了，但 T-004 那条「现场用真人鼠标核」是在 Electron 37 上做的，升级之后没有重做。
9. **用户主动休息没有计时。** 没有到期候选时，Companion 的手动入口只给一句通用的休息邀请，`allowed_actions` 是空的：没有计时，也没有确认表。旧版的「现在就休息一下」是直接起一个休息倒计时（`rest:start`）。要让面板上的「立即休息」保持原来的能力，Companion 得补一条不依赖候选的用户计时路径。
10. **旧的推迟时长在迁移里被静默丢弃。** `postponeMin` 既没有被映射，也没有列进 `dropped_keys`；`test/health/migration.test.cjs` 的夹具里设了值，但没有断言。Companion 的 `snooze_ms`（1–60 分钟）范围正好对应，接线时要补上映射和测试。
11. **老用户升级后要先过两道确认。** 7 条规则都要求 `adult_general` 为真；没有工作代理授权时工作类规则不累计。迁移把两者都置为未确认，所以升级说明是恢复原有功能所必需的一步，不是礼节（`IA-AND-FLOWS.md` §3.2）。
12. **真实窗口上的「已显示」还没有定义。** Companion 只在界面真的画出来之后才记「已展示」，2000 毫秒内没有确认就撤回预留。在真实的 Electron 窗口上，「画出来」对应哪个事件（`ready-to-show`、`paint`、`requestAnimationFrame`……）还没有定，只在合成的呈现层上验证过；托盘通知也没有可靠的「已显示」事件。细则在 `docs/vibehealth/phase04/PHASE05-HANDOFF.md` §4。
