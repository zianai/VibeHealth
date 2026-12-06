# T-010 决策记录

只记下游工作依赖、且代码与 Git 解释不了的选择。条目格式照项目记忆协议。

读法提醒：Phase 04 这一次有交付包（`docs/vibehealth/phase04/package/`，原样副本）。下面第一条的「Authority or source」是指令本身；其余各条是执行者按交付包落地时做的工程取舍。交付包已经写死的（时长、优先级、合并规则）不在这里重复，见 `src/companion/data/scheduler-policy.json` 与 `01-AGENT-SPEC.md`。

## Phase 04 正式启动，交付包取代首个增量

- Question: 交付包与上一个任务（T-009）做出的 `src/intervention` 设计冲突，以谁为准，旧代码怎么处理。
- Decision: 以交付包为准，在 `src/companion/` 重做。`src/intervention` 与 `test/intervention` 原地保留，不改写、不删除，也没有被 `src/companion` 引用；三份文档移到 `docs/vibehealth/phase04/first-increment/`。是否退役由产品负责人决定。
- Subject or revision: 基线 `51e3d35`（main 与 `origin/main` 相同）；动工前的工作树快照在 `.baseline/phase04-start-2026-12-04/`。
- Scope and conditions: 交付包的 `07-CODEX-PROMPT.md` 要求保存变更基线、禁止覆盖既有修改、不删原有测试。`npm test` 里 `test:intervention` 原样保留，companion 追加在它之后。
- Not decided: `src/intervention` 的退役；两套调度器长期并存是否会让 Phase 05 的宿主接错。
- Authority or source: direct human instruction，2026-12-04，Phase 04 正式专项指令（zip sha256 见 T-010 的 task.yaml）。

## 交付包留在仓库里

- Question: 交付包是压缩文件，解在临时目录里；下一个会话或下一位执行者读不到它，要求就只剩转述。
- Decision: 8 个文件原样复制到 `docs/vibehealth/phase04/package/`，逐字节一致（sha256 记在目录的 README 里）。两份数据文件另在 `src/companion/data/` 与 `test/companion/fixtures/` 有字节一致的副本，并由测试钉住哈希。
- Subject or revision: `docs/vibehealth/phase04/package/`。
- Scope and conditions: 这份副本只是本地的上下文，不是新的权威来源；要求和指令的权威仍来自下达指令的人。哈希对应的是工作树里的 LF 字节。
- Not decided: 无。
- Authority or source: AGENTS.md「External mutable links may appear only as context inside a local note」。

## 回执从哪扇门进 Health

- Question: Context 自带的 Health 端口按设计拒绝一切调度回执（CE41），而 Health 状态是它私有的；回执又必须和 Context 的信号排在同一条序号链上。
- Decision: 新增 `src/companion/bridge.cjs` 的共享写入器：一个 Health 状态、一套串行 reduce、两扇门。`push()` 给 Context 信号，照旧拒绝回执；`submit()` 给调度回执、行为确认与控制事件，并校验种类与来源。写入器与 Context 控制器共用同一个 ID 工厂。不改 `src/context`、`src/health`。
- Subject or revision: `src/companion/bridge.cjs`；`CE41` 仍成立，由 `test/companion/integration.test.cjs` 守着。
- Scope and conditions: 序号在提交那一刻按 `state.sequence + 1` 分配。上游把跳号记成「不确定」并打断连续性，所以两扇门必须串行。
- Not decided: Phase 05 的宿主是否直接用这个写入器，还是在它上面再包一层。
- Authority or source: 现行 `src/context/controller.cjs` 的 `createHealthPort`（`FORBIDDEN_KIND`）与 `src/health/engine.cjs` 的序号检查。

## 上游接口与交付包的三处出入

- Question: 交付包的 `02-INTERFACE-CONTRACT.md` 给 HealthPort / ContextPort 加了 `revision`、`controlsSynchronized` 等字段，真实的 Phase 02 / 03 接口里没有。
- Decision: 在适配器里补，不改上游。Health 的修订号用事件序号；Context 的修订号在快照变化时由适配器递增；时钟有效性从注入的时钟补；控制路径是否同步由适配器比较两边的同意与模式算出；`open_interventions` 与 `enabled_rules` 从 Health 状态里读出。`explain` 收候选对象而不是 ID。详见 `docs/vibehealth/phase04/ADR-INTERFACE-DIFFERENCES.md`。
- Subject or revision: `createHealthPortAdapter`、`createContextPortAdapter`。
- Scope and conditions: 没有 Context 端口时不展示（fail closed），不猜上下文。
- Not decided: 上游是否应该自己暴露修订号。
- Authority or source: 实测的 `src/health` 与 `src/context` 接口（G41 核验）。

## 什么时候算「展示过」

- Question: OFFERED 什么时候发；确认丢失或被回绝之后，同一集还能不能自动再来。
- Decision: 只有对得上当前预留令牌、且 `shown` 为真的可见确认才生成 OFFERED。呈现层在真正显示前再过一次闸门。确认超时（2000ms）按「没有显示」收尾并开始冷却，同一集不再自动重试；OFFERED 被下游回绝则撤回并封锁自动展示。两者都只能由显式 `resync()` 解除——resync 是一次有意的、新的条件。封锁不因换观测段而解除。
- Subject or revision: `src/companion/reducer.cjs` 的 `ACK`、`ACK_TIMEOUT`、`SUBMIT_RESULT`、`RESYNC`。
- Scope and conditions: 「不再自动重试」只约束自动展示；用户主动打开不受它限制。迟到的确认如果声称已经显示，一律撤回并记一条有界的投递异常。
- Not decided: 封锁是否应该在换观测段后自动解除（现在要等 resync）。
- Authority or source: `01-AGENT-SPEC.md` 的生命周期与回执表。

## 「等待了多久」从什么时候算

- Question: 防饥饿的 10 分钟从哪一刻开始等。
- Decision: 从候选第一次**通过全部准入**、却因为预算、冷却或单槽而排不上的那一刻算。被暂停、安静 / 专注、锁屏、撤权或候选自身不合格挡住的时间不算等待——那不是调度器让它等的。
- Subject or revision: `src/companion/planner.cjs` 的 `firstSeen`；`src/companion/merge.cjs` 的排序。
- Scope and conditions: 首见账本只保留此刻仍在场的候选，随观测段销毁。越级不越过任何门槛。
- Not decided: 安静 / 专注期间的时间该不该算，是个 UX 问题，未经用户验证。
- Authority or source: `01-AGENT-SPEC.md` 的 Aging 一段（只说 waiting ≥ 10 min）。

## 合并只看已经到期的

- Question: 合并窗口 5 分钟怎么理解。
- Decision: 只合并此刻都已到期、且到期时间相差不超过 300000ms 的兼容候选；不推算未来到期，也不等待。饮水只有在用户明确选择后，才作为附加提示挂到主行动是「起身活动」或「离屏休息」的介入上；较长眼休息不算宿主。睡前计划永远独占。附加的饮水只给一行文案，不带任何剂量。
- Subject or revision: `src/companion/merge.cjs` 的 `mergeableWith`；`src/companion/templates.cjs` 的 `secondaryTemplate`。
- Scope and conditions: 到期时间取上游候选自带的 `due_at_utc`；缺失就当不可合并。
- Not decided: 较长眼休息要不要也算饮水的宿主。
- Authority or source: `01-AGENT-SPEC.md` 的 Merge 一段。

## 计时到点的迟到容忍

- Question: 计时器到点时，怎么判断这段时间是连续的。
- Decision: 到点时刻与实际触发时刻相差超过 5000ms、单调时钟回拨、Context 报告采样缺口、或观测段换了，都按计时失效处理：撤回并发 CANCELLED，绝不发出 TIMER_FINISHED。
- Subject or revision: `src/companion/controller.cjs` 的 `TIMER_LATENESS_TOLERANCE_MS`。
- Scope and conditions: 5000ms 是一个工程候选，不是 UX 或医学阈值；它只是把「进程被挂起过」和「计时器晚了几毫秒」分开。
- Not decided: 这个数值没有在任何真实平台上验证过。
- Authority or source: `01-AGENT-SPEC.md`「timer only valid while … monotonic clock continuous」。

## 模型建议的边界

- Question: 可选的模型建议怎么做到不越权。
- Decision: 默认关闭，而且只在 prototype 下生效——release 下即使打开开关也不调用任何端口，合成端口也不能给真实用户的自动建议出主意。只接受自报 `synthetic: true` 的端口，别的连挂都挂不上。同一束候选只问一次（不重试）；1500ms 没有合格回复就走确定性方案；回复只能从请求列出的白名单模板里选；时机提示不产生任何延迟；撤权、换段、停止、介入失效都会作废未决的请求，迟到的回复只记一笔。请求里只有粗粒度上下文的四个档位。
- Subject or revision: `src/companion/model-advice.cjs`；`src/companion/controller.cjs` 的 `maybeRequestAdvice` / `settleAdvice`。
- Scope and conditions: 「同一束候选只问一次」在测试里抓到过两个真缺陷：采纳建议前重复请求、出错后无限重试。
- Not decided: 真实模型、真实 provider、风格变体文案；这些都需要单独授权与文案审核。
- Authority or source: `04-COMPANION-VOICE-AND-MODEL.md` 与策略种子里的 `live_model_allowed: false`。

## 文案只带交付包词典的原文

- Question: 模板词典里要不要自己补风格变体。
- Decision: 不补。`src/companion/data/templates.json` 只有 `04` 表里的 14 条原文，一条不多；风格选择的机制实现了，但没有未经审核的变体可用。载入时逐条过白名单：出现指责词、事实断言词或任何数字（含全角）就整份拒绝。任务机会文案只在 prototype、且确有运行中的合成提示时使用。
- Subject or revision: `src/companion/data/templates.json` 的 `guard`；`src/companion/templates.cjs`。
- Scope and conditions: 新增文案需要白名单与文案审核。
- Not decided: 禁用词表本身是工程判断，不是医学或语言学审核的结果。
- Authority or source: `04-COMPANION-VOICE-AND-MODEL.md` 的模板表与禁用示例。

## 行为确认只收被提议行动的确认表

- Question: 用户确认行为时，收哪些字段。
- Decision: 只收当前被提议行动（含表里列出的替代行动）的确认表字段，表外的一律在本地拒绝；回执自动关联当前介入；没报的属性不补（时长未知就是 null，不是 0，也不是计时器的时长）。同一 `action_id` 的重试内容相同则幂等、不同则视为冲突；上游没收下时明说没保存，不显示为「已记录」。暂停或会话已结束时不收集，也不重开会话。
- Subject or revision: `src/companion/controller.cjs` 的 `validateActionReport` / `runReport`；`src/companion/templates.cjs` 的 `REPORT_SHEETS`。
- Scope and conditions: 关闭提示、跳过、计时到点都不产生任何行为回执。
- Not decided: 没有当前介入时，用户能否主动记一笔（现在不能）。
- Authority or source: `02-INTERFACE-CONTRACT.md`「Only accept confirmation events for the offered action」。

## 反馈建议的算法

- Question: 「太打扰了」攒够三次之后，那条建议的具体数值怎么来。
- Decision: 把被反馈最多的那条规则的间隔，在它自己的产品范围内加一半（最少加 1），向上取到范围上限。每会话最多一条，只在用户自己打开设置时出现；用户确认之后才写入偏好，并作为一次显式的设置变更送上游。
- Subject or revision: `src/companion/feedback.cjs`；`src/companion/controller.cjs` 的 `decorateSuggestion`。
- Scope and conditions: 「加一半」是 UX 候选，未经可用性测试。
- Not decided: PD-10 的节奏预设仍然未定。
- Authority or source: `01-AGENT-SPEC.md` 的 Feedback 一段。

## 比交付包多出来的东西

- Question: 交付包建议的目录树之外，还加了什么。
- Decision: `src/companion/policy.cjs`（种子的校验与覆盖值解析，fail closed）；`templates.json` 里的禁用词表；`scripts/companion-sim.cjs`（合成仿真，依赖测试装置）。没有新增依赖。
- Subject or revision: 同上三个文件。
- Scope and conditions: 仿真脚本要求测试装置，因为它本来就不是运行入口的一部分。
- Not decided: 无。
- Authority or source: 执行者的工程取舍。

## 上游里值得下游知道的既有语义

- Question: 联调中看到的、不是本任务改得了的东西。
- Decision: 原样记录，不改上游。(1) 合并介入只要有一项被确认，介入记录就终结，其余规则的 episode 留在 offered / accepted，直到观测段结束。(2) 确认远眺时没报时长，目标满足与否是未知，规则不会重排邀请。(3) Context 把超过 15 秒的采样间隔当成缺口并换观测段。(4) `start` 之前的同意事件写进一个随即被替换的临时 Health 状态。
- Subject or revision: `docs/vibehealth/phase04/PHASE05-HANDOFF.md` 的未决项。
- Scope and conditions: 这些都是上游设计的结果，不是缺陷判断。
- Not decided: 是否需要产品负责人逐条确认。
- Authority or source: `test/companion/integration.test.cjs` 与 `scripts/companion-sim.cjs` 的实测输出。

## 首个增量后来退役了（T-011）

- Question: 上面第一条留下的「Not decided」：`src/intervention` 的退役。
- Decision: 已由产品负责人的后续指令定下并执行——退役删除（PC-14）。仓库里只剩 `src/scheduler.cjs` 这一套旧调度器，等 Phase 05 在同一次改动里接入 companion 并停掉它。
- Subject or revision: 删除前的字节归档在 `.baseline/phase04-closeout-2026-12-04/retired-intervention.tar.gz`；逐条经过在 `work/active/T-011-phase04-closeout/decisions.md`。
- Scope and conditions: 本任务 `protected_paths` 里对 `src/intervention`、`test/intervention` 的保护随之解除。`src/companion` 从来没有引用过它们，本任务的代码没有因此改动。
- Not decided: 无。
- Authority or source: direct human instruction，2026-12-04，「按照你的建议推进，并完成未闭环的事项，完成 Phase 05 进入条件」。
