# Phase 05 — 交接（Desktop Experience）

日期 2026-12-04。上游：Phase 04 Companion Agent V1.0（T-010）。下游：Phase 05 桌面体验。

2026-12-05 按 T-011（Phase 04 收尾）更新：被取代的首个增量已退役删除，Electron 升到 45.6.1，Windows 上有了第一段实机采样。

**一句话**：调度的脑子做好了，也和仓库里真实的 Health / Context 引擎接上并测过；但它还没有手和眼——没有真实界面，没有真实的展示确认，没有接进桌宠。Phase 05 要做的就是把这三样接上，而且只能有一套真实调度器。

## 1. 现在能用的东西

| 东西 | 在哪 | 状态 |
|---|---|---|
| 控制器 | `src/companion/controller.cjs`，`createCompanionController(options)` | 已实现，75 条测试通过 |
| 视图模型 | `controller.view()` → `CompanionView` | 已实现，见 §3 |
| 共享事件写入器 | `src/companion/bridge.cjs` | 已实现，真实引擎上序号链连续、零回绝 |
| 两个端口适配器 | `createHealthPortAdapter(writer)`、`createContextPortAdapter({ read, clock })` | 已实现 |
| 策略与文案种子 | `src/companion/data/{scheduler-policy,templates}.json` | 与交付包一致；改动会被测试抓到 |
| 合成适配器 | `src/companion/adapters/{fake-presenter,fake-model,memory-preferences}.cjs` | **仅测试与仿真**，不是可用的真实实现 |
| 合成仿真 | `npm run sim:companion` | 给人看一条完整时间线上的行为 |

## 2. 单启动编排

Phase 05 的宿主必须在应用启动时把它们串成**唯一的一条链**。`electron/main.cjs` 现在只 require `../src/scheduler.cjs`（旧桌宠调度器），一行 companion 都没有碰。

```
真实 OS 适配器（Phase 03 的 electron 适配器；Windows 上只实测过空闲的两个档位，锁屏与休眠没有实机事件）
      │ os_sample / lock / unlock / suspend …
      ▼
Context 控制器  createContextController({ adapter, clock, idFactory, healthPort: writer, onSnapshot })
      │ push()  —— 信号门（照旧拒绝回执）
      ▼
共享事件写入器  createSharedEventWriter({ registry, clock, idFactory, calendarResolver, config })
      ▲
      │ submit() —— 回执门（只收交付包列出的种类与来源）
Companion 控制器  createCompanionController({ healthPort, contextPort, presenter, timerPort, clock, … })
      │ reserve / hide
      ▼
真实呈现层（Phase 05 要写）：reserveAndShow(view, token, gateCheck) / hide(token, reason)
```

必须遵守的约束：

1. **同一个 `clock`、同一个 `idFactory`** 交给 Context 控制器与共享写入器。否则事件 ID 会重复、序号会断。
2. Context 控制器的 `healthPort` 就是共享写入器本身，**不是** Context 自带的 `createHealthPort`（后者拒绝回执）。
3. `onSnapshot` 里调用 `controller.reconcile()`。多余的调用会合并。
4. **只能有一套真实调度器**。接入 companion 的同时，旧桌宠的 `src/scheduler.cjs` 必须停掉，否则会出现两个提醒来源、两套倒计时。`src/intervention/` 已经退役删除（T-011）；仓库里的提醒来源只剩这一个旧调度器。
5. 时钟用单调时间。真实时钟要提供 `now() → { monotonic_ms, wall_ms, wall_utc, clock_rollback }`。
6. 计时器端口只要 `setTimeout` / `clearTimeout`。控制器全程只持有一个计时器。
7. 关掉应用时先 `controller.stop('quit')` 再停 Context：这样之后到达的任何回调都会被丢弃。

### 没有接的东西

- `start` 之前的同意事件会写进一个随即被替换的临时 Health 状态（Context 的既有行为）。宿主应先 `start` 再改同意。
- Context 把超过 15 秒的采样间隔当成缺口并换观测段。真实适配器必须保持连续，否则每次休眠恢复都会换段。
- 重启不重放任何东西。启动后头 5 分钟不做自动展示。

### Electron 版本（2026-12-05 起）

`package.json` 的开发依赖是 `electron` 45.6.1（T-011 从 37.10.3 升上来，`npm audit` 0 个公告）。宿主要知道的几件事：

- 二进制不在 `npm install` 时下载，而在**第一次** `require('electron')` 时下载到 `node_modules`，并用包里的 `checksums.json` 校验。CI、打包脚本和离线环境要为此做准备；下载慢可以设 `ELECTRON_MIRROR`。
- Electron 44 起没有 32 位 Windows 版本；macOS 最低 13；`electron` 包要求 Node 22.12 以上。Windows 10 仍是最低的 Windows。
- 45.0 起，沙箱化的 preload 里没有 `Buffer`、`setImmediate` 这些 Node 垫片，也不能 `require` 非 Electron 的模块。现在的 `electron/preload.cjs` 只用 `contextBridge` 和 `ipcRenderer`，不受影响；Phase 05 往 preload 里加东西时别用它们。
- `npm run selftest` 在这台 150% 缩放的机器上，37.10.3 过不了（「面板卡片离躺姿 9.08px」，第 18 项就停了），45.6.1 上连跑三次都过。原因没有追，只是如实记下。

## 3. 视图模型（view model）

`controller.view()` 返回一份冻结的 `CompanionView`。呈现层只渲染它，不自己拼事实。

| `state` | 何时 | 专有字段 |
|---|---|---|
| `OFFER` | 有一条介入 | `intervention_id` `reservation_token` `session_id` `generation` `channel` `kind`（`automatic` / `manual`）`template_id` `text` `secondary_template_id` `secondary_text` `candidate_ids` `primary_candidate_id` `reason_codes` `allowed_actions` `timer_options_ms` `timer` `{ id, ends_at_ms }` `timer_stopped_early` `report_sheet` `why_available` `created_monotonic_ms` |
| `MANUAL` | 用户主动打开、没有合适候选 | `reservation_token` `channel` `template_id` `text` `why_available: false` `opened_at_ms` |
| `ACK` | 刚推迟或跳过 | `template_id` `text` `intervention_id` `resume_at_ms` `at_ms` |
| `EMPTY` | 其余 | `status`：`IDLE` / `STOPPED` / `SUPPRESSED` |

共有：`schema_version` `state` `status` `mode` `synthetic`。

- `text` 已经是最终文案。**不要在呈现层改写、拼接或补充**，尤其不要加「你已久坐 X 分钟」这类估计量。
- `timer.ends_at_ms` 只用于显示剩余时间。计时不代表行为。
- `report_sheet`（仅 `status === 'TIMER_FINISHED'`）告诉界面该给用户哪些确认项：`{ action, action_kind, attributes: string[], alternatives: string[] }`。用户没填的保持 `null`，不要拿计时器的时长顶替。
- `allowed_actions` 是允许渲染的按钮：`accept` `snooze` `skip` `why`，有可用时长时另有 `start_timer`。呈现层不要自行增删。
- `why_available` 为真时可渲染「为什么提醒我」入口；它只调用 Health 的 `explain`，不补充任何事实。
- 视图里没有评分、连续、风险或诊断紧迫度。

### 与交付包草案的出入

交付包 `02 §5` 列了 `reason summary` 与 `non-sensitive errors`。本实现给的是 `reason_codes`（原因码数组，文案层只能解释这些码），没有单独的错误字段：非敏感错误走 `controller.diagnostics()`，不进视图。`timer remaining` 没有预先算好，给的是 `ends_at_ms`。

## 4. 真实展示确认（ACK）

这是 Phase 05 最关键、也最容易做错的一步。

**`OFFERED` 只在界面真的显示出来之后才发。** 预留不发任何回执。

呈现层要实现两个方法：

```js
presenter.reserveAndShow(view, token, gateCheck)   // 收到预留
presenter.hide(token, reason)                      // 撤回；必须幂等
```

`reserveAndShow` 的正确顺序：

1. 记下 `token`。
2. **在真正可见的前一刻**调用 `gateCheck(token)`。它返回 `{ ok: false, reason }` 就不要显示，并回一份 `shown: false` 的确认。
3. 窗口真的画出来之后，再回确认：
   ```js
   controller.presenterAck({
     token, session_id, intervention_id, channel,   // 原样取自 view
     shown: true,
     monotonic_ms,                                   // 可见那一刻的单调时间
   })
   ```
4. 撤回时按**确认里用的那个令牌**调用 `hide(token, reason)`。

规则：

- 确认必须带令牌、会话、介入 ID、渠道。任何一项对不上，companion 会撤回并按「没有显示」收尾。
- 2000ms 内没有确认，预留被撤回，同一集不再自动重试。**所以「画出来」必须是真实事件，不能是 `setTimeout(0)`。**
- 迟到的确认如果声称已经显示，companion 会撤回它并记一条异常。
- 同一份确认重复送达是幂等的。
- 安静 / 专注打开时撤回还没人回应的邀请；已接受的休息不动。
- 停止、锁屏、撤权之后到达的任何回调都会被丢弃。呈现层也应丢弃带旧令牌的回调。

**这件事只在合成呈现层上验证过。** 在真实 Electron 窗口上，「画出来」对应哪个事件（`ready-to-show`、`paint`、`requestAnimationFrame`……）还没有定，需要 Phase 05 实测。

### 托盘渠道

`channel === 'tray'` 时只有通知已授权才会出现。Phase 05 需要决定托盘通知怎样给出可见确认——系统通知没有可靠的「已显示」事件，拿不到就不该发 `OFFERED`。

## 5. 权限与迁移

| 事项 | 现状 | Phase 05 要做的 |
|---|---|---|
| 工作代理同意 | 候选是否合格由 Health 判定；companion 只收紧 | 接真实的同意开关 |
| 通知授权 | 隐藏时只有 `consent.notifications` 才走托盘 | 接系统通知权限 |
| 旧 quiet / hidden 迁移 | 未经用户重新确认之前保留暂停语义（`LEGACY_GATE_ACTIVE`） | 在设置里提供「确认新版语义」的入口；不要默认替用户确认 |
| 全部规则关闭 | 连通用邀请也不发 | 保持 |
| release 模式 | 所有规则仍「审核中」，因此什么都不展示 | **不要**为了让提醒出现而放宽发布门禁或改用 prototype |
| 新规则启用 | companion 从不启用任何规则 | 启用只能来自用户的设置事件 |
| 推迟时长 | 1–60 分钟，默认 5 分钟 | 在设置里暴露边界 |
| 饮水合并 | 默认关 | 需要用户明确选择 |

## 6. 数据存储

| 数据 | 现状 | 持久化条件 |
|---|---|---|
| 行为历史 | 只在 Health 的内存状态里；`history_opt_in` 默认 false | 单独授权；本专项不做 |
| 偏好 | 只有内存实现（`memory-preferences.cjs`）；`preference_persistence_opt_in` 默认 false | 单独授权；导出接口已留（`preference_export`），无授权时返回拒绝 |
| episode 账本、首见时间、预算 | 进程内存，随进程消失 | 不持久化；重启后头 5 分钟冷却、不重放 |
| 诊断 | 进程内存，最多 200 条 | 只在用户主动导出诊断时才落盘，且不含工作内容 |

删除历史会连带清掉派生的建议，并经控制路径送上游；全部删除会让上游进入暂停。

## 7. 模型与连接器：未完成项

| 项 | 状态 | 说明 |
|---|---|---|
| 真实模型 | BLOCKED | 只有合成端口。默认关闭、release 下不调用、同一束候选只问一次、1500ms 超时。接入真实模型需要：单独授权、文案审核、放开 `model-advice.cjs` 与 `controller.cjs` 里的三条限制 |
| 风格变体文案 | NOT_RUN | 机制已实现，词典里只有交付包的 14 条原文 |
| 真实 Coding Agent 的任务提示 | BLOCKED | release 下一律当作没有。接入需要单独授权，且**不得**让任务提示降低任何准入门槛 |
| 真实 OS 适配器 | PARTIAL | 2026-12-05 在 Windows 上实跑了 probe：空闲的两个档位有实机证据，无人操作的 10 分钟里工作估计没有涨。P05 / P06 / P07 / P10 仍然 NOT_RUN，macOS 没有测。见 `docs/vibehealth/phase03/PLATFORM-VALIDATION.md` |

## 8. Phase 05 进入条件

可以开始把 companion 接到桌宠上，当且仅当下面六条都成立。右列是 2026-12-05 的现状：

| # | 条件 | 2026-12-05 的现状 |
|---|---|---|
| 1 | 读过本文件、[AGENT-SPEC.md](AGENT-SPEC.md) 与 [ACCEPTANCE.md](ACCEPTANCE.md) | 文档齐备，已同步到收尾后的状态。这一条由 Phase 05 的执行者自己做到 |
| 2 | 先决定 `src/scheduler.cjs` 与 `src/intervention/` 的去留：接入 companion 时只能有一套真实调度器 | `src/intervention/` **已退役删除**（T-011）。`src/scheduler.cjs` **保留**，到 Phase 05 在同一次改动里接入 companion 并停掉旧的提醒计时。**改正常启动路径的授权还没有给**——它要由产品负责人明确说出；此前的指令都写明不改启动入口 |
| 3 | 不把真实候选展示接到桌宠，直到 Phase 03 的 G35 至少在目标 OS 上通过、且产品负责人授权接入 | 约束。G35 **仍未通过**：P05 / P06 / P10 要一段有人操作的锁屏 / 休眠会话。接入的授权未给。它挡的是下面第 3 步，不挡第 1、2 步 |
| 4 | 不修改 Health / Context 的失败闭合规则来「凑」提醒 | 约束。Phase 04 没有改过，Phase 05 也不改 |
| 5 | 不为了看到提醒而放宽发布门禁（G47 仍 BLOCKED） | 约束。G47 仍 BLOCKED |
| 6 | 真实呈现确认没做完之前，不声称「提醒已经显示」 | 约束。真实呈现层还不存在 |

一句话：还缺三样东西，都不要靠猜——**改启动路径的授权**（第 2 条）、**G35 的锁屏 / 休眠证据**（第 3 条）、**接入真实候选的授权**（第 3 条）。前两样挡的是下面第 3、4 步；第 1、2 步不碰启动路径，也不需要它们。

### 建议的实施顺序

1. 先写真实呈现层，但只接 `manual_open`（用户主动打开）——它不触发自动提醒，风险最低，可以先验证可见确认的时序。
2. 用 `prototype` 注册表加假 OS 适配器，在真实窗口上验证整条链。
3. 再接真实 OS 适配器，并完成 G35 的实机证据。
4. 最后才切换启动路径，并停掉旧调度器。

## 9. 未闭环事项

| 事项 | 归属 | 2026-12-05 的状态 |
|---|---|---|
| 真实 OS 探测（P01–P14、G35） | Phase 03 / 05 | PARTIAL。Windows 上空闲的两个档位有实机证据；P05 / P06 / P07 / P10 仍 NOT_RUN，macOS 没有测；**G35 未通过** |
| 真实界面的可见确认 | Phase 05 | NOT_RUN |
| 托盘通知的可见确认 | Phase 05 | 未定 |
| 可用性测试（所有时长都是 UX 候选） | 产品 | NOT_RUN |
| 医学审核（G47） | 独立审核 | NOT_RUN |
| 偏好与历史持久化 | 产品 + Phase 05 | 需单独授权 |
| PD-10 节奏预设、PD-04 追问交互 | 产品负责人 | 未定 |
| `src/intervention` 是否退役 | 产品负责人 | **已定**：2026-12-04 按指令退役删除（T-011） |
| Phase 03 的 G31–G37 | 上游 | 未签收 |
| Electron 37.10.3 的 2 个高危公告 | 仓库 | **已处理**：升到 45.6.1，`npm audit` 0 个公告（T-011） |
| 封锁是否应在换观测段后自动解除 | 产品 / 工程 | 已由交付包定：只由显式 resync 解除，换观测段不解除 |
| 封锁、防饥饿、冷却在真实平台上的体感 | Phase 05 | 未验证 |
| 改正常启动路径的授权 | 产品负责人 | **未给**。Phase 05 做到第 4 步之前需要 |
| 诊断截图的缩放 | Phase 05 | 未查。面板截图在 45.6.1 下是 481×418，37.10.3 下是 720×624；内容相同，像素密度不同。只影响 `capturePage` 的诊断截图 |

## 10. 上游里值得知道的既有语义

这些都是 Health / Context 设计的结果，不是缺陷判断：

1. 合并介入只要有一项被确认，介入记录就终结；其余规则的 episode 留在 offered / accepted，直到观测段结束。
2. 确认远眺时没报时长，目标满足与否是未知，规则不会重排邀请。
3. Context 把超过 15 秒的采样间隔当成缺口并换观测段。
4. 暂停、锁屏、撤权、会话结束都会让上游自己把进行中的介入置为 `cancelled`；companion 检测到之后不补发回执。

## 11. 怎么验证现在的东西

```bash
npm run test:companion                          # 75 条
node --test test/companion/integration.test.cjs # 只看与真实引擎的联调：10 条
npm run sim:companion                           # 一段 200 分钟的虚拟时间线
```
