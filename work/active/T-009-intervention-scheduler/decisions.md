# T-009 决策记录

只记下游工作依赖、且代码与 Git 解释不了的选择。条目格式照项目记忆协议。

读法提醒：Phase 02、Phase 03 各有一份交付包规定范围。Phase 04 没有。下面的「Authority or source」里，只有第一条是指令本身；其余各条是执行者在那条指令的范围内，按 PRD、事件契约与交接件里的**建议**做的工程取舍。它们都还可以被产品负责人改掉，改了之后以新指令为准。

> **2026-12-04 稍后补记**：上面「Phase 04 没有交付包」只在本记录写成的那一刻成立。此后人下达了 Phase 04 正式专项指令并带来交付包，设计与这里的若干取舍冲突（合并时机、无回应过期、任务提示、主行动排序、频率预算、发 OFFERED 的时机）。**以交付包为准**，现行取舍记在 `work/active/T-010-companion-agent/decisions.md`。本记录只解释 `src/intervention` 为什么是现在这个样子；其中「给精灵图工具加校验」一条仍然有效。

> **2026-12-04 收尾补记（T-011）**：这里描述的 `src/intervention` 与 `test/intervention` 已按产品负责人的后续指令退役删除（PC-14）。下面的条目从此只是在解释一段已经被取代的设计，不再是现行代码的说明；要找回当时的字节，只有本机 `.baseline/phase04-closeout-2026-12-04/` 里的归档。现行取舍在 `work/active/T-010-companion-agent/decisions.md`。

## Phase 04 的启动与首个增量的边界

- Question: 是否开始 Phase 04，没有交付包时范围怎么定。
- Decision: 开始，但只做有界的第一个增量：`src/intervention/` 下一个独立的 Intervention Scheduler（合成夹具可测），不接入桌宠启动路径，不提交、不推送。范围取自 PRD §10、EVENT-CONTRACT §10 对「Phase 04（调度）」的那一句、PHASE04-HANDOFF §2.3–2.4。
- Subject or revision: 基线 `51e3d35`（main 与 `origin/main` 相同）。
- Scope and conditions: 进入条件四条都按住了——读过交接件与 G31–G37；没有把真实候选接到桌宠（G35 仍 BLOCKED）；没有改 Context 的失败闭合规则；没有做 Companion / 视觉重构 / 云 / 真实 Agent。Companion Agent 与 LLM 那一半没有做。
- Not decided: PD-10 的节奏预设；PD-04 的追问交互；Phase 03 的 G35 实机证据；Phase 04 何时算结项。
- Authority or source: direct human instruction，2026-12-04，原话「https://github.com/zianai/VibeHealth 帮我克隆该项目到本地，继续开发」。「继续开发」没有指明做什么；把它读成「按仓库自己的恢复焦点接着做下一阶段」，是执行者的解读。

## 调度回执从哪扇门进 Health

- Question: Context 自带的 Health 端口按设计拒绝一切调度回执（CE41），而 Health 状态是它私有的。调度器的 `OFFERED / EXPIRED / CANCELLED` 怎么进同一个状态。
- Decision: 新增 `createHealthSessionPort`：一个 Health 状态、三扇门。`push()` 给 Context 信号（照旧拒绝回执），`pushReceipt()` 只收调度器的三种回执，`dispatch()` 给宿主转发用户与呈现层的回执。三扇门走同一套串行 reduce。协调器优先用 `pushReceipt()`；端口没有这扇门时退回 `push()`。不改 `src/context`。
- Subject or revision: `src/intervention/session-port.cjs`、`src/intervention/coordinator.cjs`。
- Scope and conditions: 这是 Phase 05 把三者接到一起时本来就要有的接缝。Context 的端口一个字没动，CE41 仍然成立。
- Not decided: Phase 05 的宿主是否直接用这个端口；呈现层的用户回执是否也走 `dispatch()`。
- Authority or source: 现行 `src/context/controller.cjs` 的 `createHealthPort`（`FORBIDDEN_KIND`）加上 PRD §8 的职责链。

## 合并窗口是「等一等」，不是「提前发」

- Question: PRD §5.1 的「5 分钟窗口仅合并可兼容且即将到期的提醒」怎么落地。
- Decision: 已到期的那一束如果发现有兼容规则将在合并窗口内到期，最多等一个窗口再发；窗口过了就单发。「即将到期」是一个预测（假定合格工作继续），不是承诺。
- Subject or revision: `src/intervention/reducer.cjs` 的 `decideOffer`、`src/intervention/merge.cjs` 的 `awaitingMerge`。
- Scope and conditions: 没法「提前发」——Health 的 `OFFERED` 只接受此刻在候选集合里的候选，提前发会被 `UNKNOWN_CANDIDATE` 回绝，而改 Health 契约不在本任务范围内。时间锚定的睡前计划不等；有正在运行的任务提示时也不等（眼下就是好时机）。
- Not decided: 5 分钟这个值是否合适（PD-10，待可用性测试）。
- Authority or source: PRD §5.1；EVENT-CONTRACT §10；`src/health/engine.cjs` 的 `OFFERED` 分支。

## 合并的兼容性与主行动

- Question: 哪些到期候选可以合成一条介入，谁来说主要行动。
- Decision: 所有工作代理类规则两两兼容，同时到期就并成一条；睡前计划（日历规则）独占，先发，其余到期的等它处置完。主行动按「目标时长最长优先，其次合并族顺序（活动、离屏、饮水、睡眠），其次最 overdue，其次规则 ID」排，稳定且全序。
- Subject or revision: `src/intervention/merge.cjs`、`src/intervention/data/scheduler-policy.json` 的 `primary_ranking`。
- Scope and conditions: 合并只管展示。每条规则的结果仍由 Health 按用户各自确认的行为单独判定，合并本身不完成任何行为（A21）。`goal_ms` 只用于排序，不进决策视图，避免在 release 未批准时外泄默认值。
- Not decided: 是否需要更细的兼容表（比如把饮水排除在某些组合外）；PS-06 整体仍未获产品负责人确认。
- Authority or source: PRD §5.1「已到期活动与用眼提示可合并为……」「长休息覆盖较短的同类休息」；PRD §4.3「一项主要行动……其他可合并动作在详情展示」。

## 无输入不确定期间要不要展示

- Question: PHASE03-HANDOFF §6 第 6 项——`INACTIVITY_UNCERTAIN` 期间到期的候选保留可读，设备不在观测状态时是否展示，留给 Phase 04 定。
- Decision: 默认不主动展示（`NO_RECENT_INPUT`）。两个例外让它重新成为合适的时机：还有效的任务提示是 `running`；或有还有效的「仍在工作」声明。
- Subject or revision: `src/intervention/gates.cjs`。
- Scope and conditions: 无输入不等于离开了，也不等于在休息；对着空椅子弹提示只会在过期后变成一条 unknown。声明与任务提示都只说明「这一刻可以打扰」，不说明人在盯屏。
- Not decided: 这是未经用户验证的 UX 假设；`running` 之外的任务提示种类目前不改变时机。
- Authority or source: PRD §6 `INACTIVITY_UNCERTAIN` 一段；PRD §1.1 第二条（Agent 执行时轻量提示）。

## 任务提示怎样影响时机

- Question: 合成的 `task_hint` 在调度里算什么。
- Decision: `running` 是好时机——不等合并窗口，并允许在无输入不确定期间展示；`waiting_user` 是坏时机——暂缓新的主动提示，但不撤回已经挂在屏幕上的邀请；其余种类中性。过期或缺失的提示不算数。
- Subject or revision: `src/intervention/gates.cjs`（`suppression` 与 `timing` 两类分开）。
- Scope and conditions: 任务提示只影响打扰时机，不进入工作代理，也不改变任何规则。真实 Coding Agent 尚未接入，目前只有合成提示。
- Not decided: `completed` 之后的一小段时间算不算好时机。
- Authority or source: PHASE04-HANDOFF §2.3「合成 task_hint：只影响打扰时机」。

## 挂着的邀请什么时候收尾

- Question: 一条没人回应的邀请挂多久；安静、锁屏、候选失效时怎么处理。
- Decision: 从最近一次状态变化起，过了 `offer_ttl_ms` 还没有回应就收尾——`offered` 状态标 `expired`，更后面的状态只能 `cancelled`，理由都是 `no_response`，不生成任何行动记录。计时进行中，从计时预计结束起算。安静 / 专注，或躲起来且不允许通知：撤回还没人回应的邀请（`presentation_suppressed`）；已经接受的休息不动。硬门闩（锁屏、暂停、撤权……）关上时收尾一切。候选自身不再可展示：撤回（`candidate_withdrawn`）。推迟：不另加冷却，到用户指定的那一刻就可以再谈。
- Subject or revision: `src/intervention/reducer.cjs` 的 `resolveActive`、`expiryDeadline`。
- Scope and conditions: Health 自己在观测段结束时已经 `cancelled` 的，调度器不重复发回执。`offered → accepted → timer_running → timer_finished` 之后是否追问一句，是 PD-04 的事，这里只保持占用直到用户处置或超时。
- Not decided: `offer_ttl_ms` 默认 5 分钟只是候选；PD-04 的追问交互。
- Authority or source: PRD §4.3「无响应为 unknown」；EVENT-CONTRACT §7 的合法转换。

## 回到活跃之后先安顿一会儿

- Question: 设备从「无输入不确定」回到「活跃估计」时，压了半天的邀请要不要立刻发。
- Decision: 同一观测段内，回到活跃估计后等 `reentry_grace_ms` 再发（`REENTRY_GRACE`）。换观测段（锁屏恢复、暂停恢复）不套这段宽限——预算已经清空，本来就要重新攒满一个完整间隔。
- Subject or revision: `src/intervention/reducer.cjs` 的 `plan`。
- Scope and conditions: 宽限锚定在调度器**看到**转变的那一拍。宿主应在每次快照变化后调用 `tick()`，锚点才贴近真正回来的时刻。宽限可以设为 0 关掉。
- Not decided: 5 分钟是否太长；是否值得保留。
- Authority or source: PRD §6「恢复时按上下文评估」；PRD §1.1 第一条「在我可以接受的时机提示我」。

## 时长参数住在哪

- Question: 合并窗口、推迟、冷却、过期、宽限的数值放在哪里。
- Decision: 合并窗口、推迟、冷却只有一个可写家——`src/health/data/rules.json` 的 `policy_defaults`，经 `registry.policy` 读取（PD-10 说过 Phase 02 先做成可配置字段）。过期与宽限是调度器独有的，放在 `src/intervention/data/scheduler-policy.json`。解析顺序：调用方显式配置 > 注册表 > 兜底值。
- Subject or revision: `src/intervention/policy.cjs`。
- Scope and conditions: 没有定「推荐 / 低打扰 / 自定义」预设的任何参数值。
- Not decided: PD-10 全部——预设值与 5 / 5 / 5 是否合适，要等可用性测试。
- Authority or source: `rules.json` 的 `policy_defaults.notes`「合并及冷却由Phase04实现」；DECISIONS PD-10。

## 给精灵图工具的环境变量加一道校验

- Question: `tools/make-sheets.js` 的 `norm` 模式把环境变量 `NORM_FILE` 不加校验地拼进读入路径、写盘路径，并插进注入页面的脚本文本。要不要在 Phase 04 里动它。
- Decision: 加一道校验，只接受纯文件名（`path.basename(file) === file` 且匹配 `^[\w][\w.-]*$`），否则报错退出。其余不动。
- Subject or revision: `tools/make-sheets.js`，`norm` 分支开头新增 5 行。
- Scope and conditions: 这不是 Phase 04 的范围，也不是产品决定，而是平台的安全规则——收尾复查在本轮报了「路径穿越」。文件本身不是本轮写的：它与 `origin/main` 逐字节相同，来自初始快照 `581e074`；扫描器把它算进本轮，大概是以克隆前的空目录为基线。风险也低：一个手动运行的一次性开发工具，值来自操作者自己的环境变量。但模式属实，所以修掉。默认值 `sleep.png` 与注释里写的用法不变；姿态图文件名全是 ASCII，收紧规则不会挡住既有用法。
- Not decided: 这个工具里其余环境变量都是数值，没有已知问题，没有动。
- Authority or source: platform safety rules（AGENTS.md 权威顺序第 1 条）下的收尾安全复查。不是 direct human instruction，也不构成产品确认。
