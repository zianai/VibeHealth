---
task_ref: "work/active/T-006-vibehealth-phase01/task.yaml"
subject: "git:87e24618516cb7dc0e206f80bdccb9191ae16d12"
subject_ref: ""
subject_paths:
  - "docs/vibehealth/phase01/PRD.md"
  - "docs/vibehealth/phase01/ACCEPTANCE.md"
  - "docs/vibehealth/phase01/BASELINE-AUDIT.md"
  - "docs/vibehealth/phase01/DECISIONS.md"
---

# VibeHealth · Phase 02 交接（PHASE02-HANDOFF）

| 项 | 内容 |
|---|---|
| 版本 | 2（2026-12-04，登记门禁签收与 Phase 00 调研之后的更新；版本 1 是签收时的 `15cc98c`） |
| 性质 | Phase 01 → Phase 02 的交接件；同时是本仓库项目记忆协议里 T-006 的交接记录 |
| 状态 | Phase 01 门禁已签收，专项已结项。进入条件 EC-1、EC-2、EC-4、EC-5、EC-6、EC-7 已满足；EC-3 只差医学审核人。Phase 02 已按产品负责人 2026-12-04 的开发指令实施，并已提交到本地分支 |
| 内容 | 交接状态、Phase 02 进入条件、Health Engine 最小接口、测试策略、可先用 mock 验证的规则、依赖阻塞、Evidence Registry 审核任务 |
| 没有的 | 没有任何实现代码；§4–§9 的设计没有被逐条确认过 |

## 1. 这份文件是什么

- 它是离开者的陈述。接手的人应当对照仓库核实，不要把它当作权威、批准或验证结论。
- 文件头的 YAML 是项目记忆协议要求的交接元数据：`task_ref` 指向所属任务；`subject` 绑定四份主文档（PRD、ACCEPTANCE、BASELINE-AUDIT、DECISIONS）的精确内容。**本文件自身不在绑定范围内**——对象不能包含自己。四份主文档此后一旦被改动或提交，`subject` 就不再匹配，那时以文档本身为准。
- 读的顺序：先看 [DECISIONS.md](DECISIONS.md) §0 弄清哪些是已定的、哪些只是建议；再看 [PRD.md](PRD.md)；需要工程细节时查 [BASELINE-AUDIT.md](BASELINE-AUDIT.md)；验收口径在 [ACCEPTANCE.md](ACCEPTANCE.md)。

## 2. 交接状态

### 2.1 已完成

- 五份文档落在 `docs/vibehealth/phase01/`。PRD 保留了交付包的全部条目与编号，修订处在它的 §12 逐条列明；ACCEPTANCE 原样保留 A01–A40 与 G01–G08，全部标为待测。
- 新版 PRD 与 `581e074` 逐项对齐：按 R01–R09 与 A01–A40 的差距清单（BASELINE-AUDIT §5）、14 项有意变更的旧行为及迁移建议（§6）、保留 / 重构 / 拆分 / 新增的处置建议（§8）、只读审计发现的缺陷与加固待办（§7）。
- 任务记录 `work/active/T-006-vibehealth-phase01/task.yaml`。`project/state.yaml` 的恢复焦点指向了它；之前的焦点 T-005-bubble-theme 原样保留，仍在等人审。
- **门禁签收**：产品负责人于 2026-12-04 签收了 G01–G08，T-006 据此结项。正式记录在 `work/active/T-006-vibehealth-phase01/decisions.md`。
- **Phase 00 调研已入仓**：产品负责人同日提供的医学循证调研照录在 `docs/vibehealth/phase00/MEDICAL-EVIDENCE-RESEARCH.md`，文首有与 Phase 01 文档的对照说明。

### 2.2 未完成

- DECISIONS §4：PD-06、PD-09 已按建议定下；PD-03、PD-04、PD-16 已由 Phase 02 交付包规定并由引擎实现。其余产品选择与 §5 的医学复核 MR-00…MR-07 仍未决。门禁签收没有逐条答复它们。
- 签收之后追加的修订（登记签收、接入 Phase 00、DECISIONS 新增五条）不在签收范围内。产品负责人随后授权「文档里没有要求的按建议」处理，它们已提交为 `f1b9fbc` 与 `0803fdb`，但**没有被逐条过目**。
- 没有验证的：`npm run selftest`、真实桌面上的一切、macOS、性能、医学信源。BASELINE-AUDIT §12 列了 16 项未核验。

### 2.3 工作区状态

- 分支 `zianai/VibeHealth`，worktree 在 `C:\Users\loctek\orca\workspaces\护眼精灵桌宠\VibeHealth`。审计基线是 `581e074`。
- 已提交、**没有推送**的四个提交：`7197b5e`（PRD 与验收矩阵）、`dff7470`（基线审计）、`670f959`（决策登记）、`15cc98c`（版本 1 的本文件、T-006 任务记录、`project/state.yaml`）。签收对象是 `15cc98c`。
- 签收之后的修订也已提交：`f1b9fbc`（Phase 00 调研入仓）、`0803fdb`（四份主文档的登记性修订、`task.yaml`、`decisions.md`），以及版本 2 的本文件。Phase 02 开发期间 `DECISIONS.md` 再次修订，已纳入 `60daed2`；本文件头的 `subject` 绑定该提交。stash 为空。
- 主检出（`F:/projects/护眼精灵桌宠`，`main`）没有碰。
- 本 worktree 没有安装 Electron 二进制：`node_modules/electron/` 下缺 `dist/` 与 `path.txt`。

### 2.4 实际做过的检查

| 检查 | 结果 |
|---|---|
| `npm test`（代码仍是 `581e074`，Node v24.13.0） | 31 条，通过 31，失败 0。审计开始时跑过一次，全部文档落地之后又跑了一次，结果相同；两次前后 `git status` 都只含本次新增的文档与记录 |
| 调度器只读探针 | 见 BASELINE-AUDIT 附录 A |
| 项目记忆校验器，焦点模式（只看恢复焦点任务 T-006） | **通过**：任务记录、各引用、交接对象摘要都有效 |
| 项目记忆校验器，`--full`（全部活动任务） | **2 个错误，全部是既有的**：T-002、T-003 的 `task.yaml` 里 `notes` 用了块标量，协议只接受扁平 YAML。本次改动前后的报错逐字相同，没有新增；这两个任务文件没有改动 |
| `npm run selftest`、`npm run shot`、`npm start` | **没有运行**。原因：会开可见窗口并动桌宠窗口（用户正在用这台机器），会覆盖根目录截图，而且本 worktree 没有 Electron 二进制 |

### 2.5 不翻聊天就不知道的上下文

- 交付包原件在仓库之外：本机 `D:\Users\loctek\Downloads\VibeHealth-Phase01-Product-Definition.zip`，sha256 以 `8f2087d7` 开头（全表在 BASELINE-AUDIT §1.1）。要追溯交付包原文只能靠它。
- Phase 00 调研则是从会话文本照录进仓库的，没有独立的原件文件；落地时做过的排版规范化列在那份文件的开头。
- 探针脚本是临时文件，放在仓库之外，可能已被清理；BASELINE-AUDIT 附录 A 留了可直接复跑的核心片段。
- 校验器对 T-002、T-003 报的两个错误是既有问题，不是这次带来的，这两个任务文件没有改动。
- 恢复焦点被改过一次。如果更愿意让它留在 T-005，把 `project/state.yaml` 的 `active_task` 改回去即可，不影响其他内容。
- 凡是会开窗、移动光标或注入输入的命令，在用户正在使用这台机器时不要跑；要跑先问。

### 2.6 风险

- 把 PRD 的候选内容当成已定需求。门禁签收的是文档，DECISIONS §3 的设计建议和 §4 的产品选择都没有被逐条确认。
- 把 Phase 00 调研当成审核结论。它自述未经独立医学专家审核，定位信息也没有被本项目核对。
- 医学类的数字在复核之前进了文案。PRD §5.2 的展示门槛就是为此设的。
- 把现有 31 条测试当成「要改到通过」的对象。它们是旧行为的特征测试，只能随明确认可的语义变更迁移（A34）。
- 文档里的行号绑在 `581e074`，代码一动就会漂移；函数名更耐用。
- 交接对象失效：`subject` 对不上时，这份交接里的「已完成」陈述不再可信。

### 2.7 接手后的第一步

1. PD-06、PD-09 已由产品负责人按本文件的建议定下（2026-12-04，「文档里没有要求的按建议」）：Phase 02 维持零依赖的 CommonJS 加 `node:test`；范围按 §4 的切分，把单条介入的生命周期与设置迁移的纯映射纳入。
2. 本地分支上的提交都没有推送；推不推送由产品负责人决定。
3. 为 Phase 02 建任务记录，把上面的答案写进它的范围与非目标，再把恢复焦点指过去。

## 3. Phase 02 进入条件

交付包的执行约束写的是「不要开始 Phase 02，等待用户批准」。**EC-1 到 EC-5 全部满足之前不开始。**

| # | 条件 | 现状 |
|---|---|---|
| EC-1 | 产品负责人签收 G01–G08（ACCEPTANCE §2） | 满足：2026-12-04 签收，对象是提交 `15cc98c` 时的文档 |
| EC-2 | 两条启动前必须有答案的产品决定：PD-06（工具链边界）、PD-09（Phase 02 范围切分） | 满足：2026-12-04 产品负责人答复「文档里没有要求的按建议」，即维持零依赖 CommonJS、范围按 §4 切分 |
| EC-3 | 医学复核有着落：审核人（PD-15）与 H01–H20 信源清单到位 | 一半：信源清单已由 Phase 00 调研提供并入仓；审核人未定。不阻塞引擎骨架，阻塞任何带医学出处的数字与 Evidence 视图的内容 |
| EC-4 | 文档已提交，Phase 02 从一个提交过的基线开始 | 满足：全部文档已提交到本地分支 `zianai/VibeHealth`，未推送 |
| EC-5 | 确认落地方式：Phase 02 是**新增**模块与测试，不改 `src/scheduler.cjs`、不改 `electron/`、不改现有 31 条测试，应用的运行行为保持不变（DECISIONS PS-14） | 满足：Phase 02 交付包的执行指令同样要求不改运行入口、不覆盖旧调度器；产品负责人已下达 Phase 02 开发指令 |
| EC-6 | 为 Phase 02 建任务记录，写明目标、范围、非目标、验收，恢复焦点指过去 | 满足：`work/active/T-007-health-engine/`，恢复焦点已指向 T-007 |
| EC-7 | 环境：Node 18 以上即可，不需要 Electron 二进制 | 满足（本机 v24.13.0，`npm test` 31/31） |
| EC-8 | 知情项，不阻塞：校验器对 T-002、T-003 的两个既有错误；本 worktree 没装 Electron 二进制 | 已知 |

还有三条决定不在进入条件里，但**最晚在冻结相应契约之前**必须有答案：PD-03（记录的范围，建议只记确认）、PD-04（无响应记为未知）——冻结 ActionRecord 之前；PD-16（睡眠提醒填入睡时间还是由起床时间反推）——定 R06 规则的触发方式之前。

## 4. Health Engine 的最小接口（设计级，不是代码，不冻结语言）

### 4.1 范围

按 PRD §10，Phase 02 做的是 Evidence Registry、Health Engine、Clock、事件契约和单测，用模拟的时间和上下文，不重写界面。具体切分见 DECISIONS PD-09。下面只描述职责与数据形状。

### 4.2 数据形状示意

```text
Clock
  wallNowMs()          墙钟。只用于日历类规则：睡前、同夜去重
  monotonicNowMs()     单调时钟。用于一切时长
  观测中断             挂起、过长的 tick 间隔、进程重启 → 记为未知区间，不回填
  测试里整体换成假时钟：advance(ms) / setWall(ms)
```

```text
ContextEvent          Phase 02 只定契约；真实来源是 Phase 03 的 OS Adapter
  id, kind, timestamp_utc, monotonic_ms_if_available, source, confidence, session_id
  kind 候选：input_observed · inactivity_threshold_reached · still_working（自报）
             session_lock · session_unlock · system_suspend · system_resume
             session_start · session_end · clock_discontinuity
  source：os_adapter · user · app
  不含按键内容、窗口标题、屏幕内容
```

```text
ContextState          PRD §6 的六态。建议拆成两个维度，而不是一个六值枚举：
  activity: ACTIVE_ESTIMATE | INACTIVITY_UNCERTAIN | LOCKED_OR_SUSPENDED | UNKNOWN（平台不支持信号）
  userMode:  NONE | FOCUS_QUIET | PAUSED      hidden: 布尔
  HIDDEN 不影响估计；旧安装「安静即暂停」的迁移由 PD-01 决定
```

```text
ExposureEstimate      category, estimated_duration_ms, quality, observed_segment_id,
                      last_update, unknown_intervals
                      不是临床测量；估计的实现归 Phase 03
```

```text
EvidenceRecord        字段照 PRD §7。review_status 在真实信源登记之前一律是「未复核」
HealthRule            字段照 PRD §7。parameter_status ∈ guideline | research-informed | ux-policy
```

```text
PolicyEvaluator.evaluate(rules, settings, contextState, estimates, clock) → RuleEvaluation[]
  RuleEvaluation { rule_id, due, reason_code, rule_version, estimate_ref }
  纯函数、确定性：不读时钟，不做 I/O，同一输入同一输出
```

```text
mayShowNumber(rule, evidenceRegistry) → 布尔
  规则引用的全部证据都已复核才返回真；否则界面用不带医学出处的数字的文案（A30）
```

```text
Intervention（单条的生命周期）
  eligible → due → offered → accepted / timer_running → timer_finished → confirmed
  任一状态 → snoozed | skipped | dismissed | expired | cancelled
  事件带唯一 id；同一个 id 重放不产生第二次效果
  timer_finished 之后的确认是独立事件；没有确认就是 unknown，不是「未完成」
  多条介入之间的合并、去重、免打扰归 Phase 04
```

```text
ActionRecord          intervention_id, action_kind, timestamp, outcome, source,
                      可选 duration / volume / unit, evidence_quality
  outcome ∈ confirmed | skipped | snoozed | dismissed | expired | cancelled | unknown
  落不落盘、落哪些 outcome 由 PD-03 决定。
  Phase 02 提供两个实现：内存实现（测试用）和什么都不存的空实现（默认）
```

```text
migrateLegacyState(rawJson) → { settings, legacy_flags, dropped_keys }
  纯函数。输入合成的旧 state.json 夹具，输出新结构的设置与旧语义标志
  永不生成历史；认不出的键丢弃并报告。实际的文件备份与原子写在 Phase 05
```

### 4.3 Phase 02 明确不做

不接任何平台 API（`powerMonitor`、系统空闲、通知）；不做估计的实现；不碰界面；不改现有调度器；不引入依赖（除非 PD-06 另有决定）；不登记真实医学信源。

## 5. 测试策略

1. **时间全部注入。** 假时钟提供 `advance(ms)`（单调）与 `setWall(ms)`（墙钟）。测试里不出现 `Date.now()` 和 `setTimeout`。现有调度器测试已经是这个写法，沿用。
2. **场景即验收。** 每个测试的名字带上它覆盖的验收编号（例如「A15 锁屏期间停止累计」），ACCEPTANCE 里 U 类的条目可以直接对账。
3. **确定性。** Policy Evaluator 是纯函数；将来如果引入任何随机性，必须可注入。
4. **幂等。** 每个接受事件的入口都有「同一事件 id 重放 N 次等于 1 次」的测试（A16、A23）。
5. **不变式。** 任何事件序列下：估计时长在非活动态不增长；各段时长之和不超过观测到的时长；没有确认事件就不会出现 `confirmed`。
6. **日历边界。** 用注入的墙钟和时区跑跨午夜、夏令时切换夜、时区变化、时钟回拨（A12），不依赖本机时区。
7. **迁移夹具。** 合成的旧 `state.json` 样本——正常、缺键、类型不对、JSON 被截断、带界面相位——各对应期望的设置、旧语义标志、被丢弃的键（A33）。夹具永远不使用真实用户数据。
8. **展示门槛。** 证据未复核时 `mayShowNumber` 为假（A30）。
9. **旧测试不动。** 现有 31 条保持原样、保持通过，直到 Phase 05 切换（A34、EC-5）。
10. **运行方式不变。** 新测试加进 `npm test`；仍然纯 Node、不需要 Electron、不写文件、不联网。

## 6. 可以先用 mock 验证的规则

这些都不需要真实桌面，Phase 02 用假时钟和假事件就能测。编号对应 ACCEPTANCE。

| # | 场景 | 期望 | 验收 |
|---|---|---|---|
| S1 | 护眼倒计时走完，用户没有确认 | 状态为 `timer_finished`，结果记为 unknown；不出现 confirmed | A05、A22 |
| S2 | 倒计时走完后用户确认 | 结果为 confirmed；按规则安排下一次到期 | A05 |
| S3 | 用户确认「起来走动了」 | 只满足活动规则，不满足远眺规则 | A07 |
| S4 | 用户确认一次 8 分钟的离屏休息 | 按覆盖条件满足长间歇规则并覆盖活动规则，只计一次 | A21 |
| S5 | 用户跳过 | 这条介入结束；暴露估计不清零；下一次提醒按规则安排 | A22 |
| S6 | 用户推迟 | 只有展示计划变化；到期状态与估计不变 | A22 |
| S7 | 5 分钟没有输入 | 进入不确定状态，估计暂停；用户声明「仍在工作」后回到活动估计，来源记为自报 | A14 |
| S8 | 锁屏、挂起 40 分钟后恢复 | 不累计；不回填；新会话；至多一条提示 | A15 |
| S9 | tick 间隔出现 10 分钟空洞 | 记为未知区间；不补记 | A16 |
| S10 | 同一个事件 id 送两次 | 效果等于一次 | A16、A23 |
| S11 | 安静模式下有规则到期 | 记下到期，不主动提示；退出安静后只评估出一条 | A17 |
| S12 | 暂停期间送来感知事件 | 不接受；恢复后开始新的观测段 | A18 |
| S13 | 两条规则在合并窗口内先后到期 | 一条介入，带两个规则 id 和各自的理由码 | A20 |
| S14 | 会议结束后三条规则都已过期 | 只提示一条最相关的，其余重新评估，不排队 | A23 |
| S15 | 计划入睡 23:30，提前 30 分钟；跨午夜；夏令时切换夜；时区变化 | 每个本地夜晚至多一次 | A12 |
| S16 | 同一夜里系统时钟被回拨一小时 | 不重复提示 | A12 |
| S17 | 饮水目标关闭 | 不出现任何「补齐」提示 | A10 |
| S18 | 用户刚确认喝过水 | 静默跳过这一次饮水检查 | A08 |
| S19 | 证据未复核 | `mayShowNumber` 为假 | A30、A04 |
| S20 | 迁移：五类旧 `state.json` 夹具 | 已知设置保留、旧语义标志正确、坏数据安全降级、不生成历史 | A33、A02 |
| S21 | 饮水与睡前未启用 | 永不到期 | A02 |
| S22 | 逐条规则启停与参数覆盖 | 取值落在产品范围内并生效 | A03 |

## 7. 依赖阻塞

| 类别 | 阻塞项 | 影响什么 | 谁来解 |
|---|---|---|---|
| 产品决定 | PD-06、PD-09 | Phase 02 的范围与工具 | 已按建议定下（2026-12-04） |
| 产品决定 | PD-03、PD-04、PD-16 | ActionRecord 契约、R06 规则的触发方式；最晚在冻结契约之前 | 产品负责人 |
| 医学 | MR-00：审核人未定（清单已到位）；14 条信源的定位与断言未核对 | 带医学出处的数字、Evidence 视图的内容 | 产品负责人（PD-15）与独立审核人 |
| 工具链 | Phase 02 本身没有新增：Node 18 以上加 `node:test` | — | — |
| 工具链 | 重切字体需要原字体文件和 Python 的 fonttools、brotli，两者都不在仓库里 | 新文案落地（Phase 05） | 需要提供原字体文件 |
| 环境 | Electron 二进制未安装 | `selftest`、`shot`、`start`（Phase 03 起需要） | 需要用户同意安装 |
| 环境 | 没有 macOS 真机，没有签名配置 | Phase 03 的 macOS 适配 | 产品负责人（PD-05） |
| 仓库 | Phase 00/01/02 文档已提交到本地分支，产品负责人已授权推送 | — | — |
| 仓库 | 校验器的两个既有错误 | `--full` 校验不过 | 由人决定何时修 |
| 仓库 | T-002 到 T-005 待人工验收 | Phase 05 的视觉基线 | 产品负责人（PD-14） |
| 依赖 | Electron 37.10.3 的安全支持窗口没有核对 | 安全；是否升级 | 独立的依赖审计（BASELINE-AUDIT DEP-01） |

## 8. Evidence Registry 审核任务

| # | 任务 | 产出 | 前置 |
|---|---|---|---|
| ER-00 | 指定审核人（清单已经到位：Phase 00 调研 §八、§十一） | 审核人的姓名或角色 | PD-15 |
| ER-01 | 约定登记标准 | EvidenceRecord 每个字段的填写规则；审核状态的取值与签署方式 | ER-00 |
| ER-02 | 逐条核对 Phase 00 第十一节的 14 条定位信息（PMID、DOI、ISBN、URL 是否指向所说的文献） | 每条「定位正确 / 不正确 / 无法确认」 | ER-00 |
| ER-02b | 核对 R01（H01 / H10） | 证据记录；写明适用人群与限制 | ER-01 |
| ER-03 | 核对 R02（H02 / H03） | 同上 | ER-01 |
| ER-04 | 核对 R03（H04 / H05） | 同上；写明两处来源各自支持什么，不合并成一条「标准」 | ER-01 |
| ER-05 | 核对 R04 / R05（H06 / H07） | 同上；写明适用条件与限液边界 | ER-01 |
| ER-06 | 核对 R06（H08 / H09） | 同上；写明它不是个体处方 | ER-01 |
| ER-07 | 核对 2025 年电脑提醒综述 | 结论强度；产品表述的上限 | ER-01 |
| ER-08 | 文案与免责声明审查 | 逐句结论（A38） | ER-02 到 ER-07 |

Phase 02 能先做的部分：注册表的数据结构、加载、`mayShowNumber` 门槛，用**合成的**证据记录（明确标注为演示数据，不是真实信源）来测门槛逻辑。真实信源的登记等 ER-00。未复核的证据记录在界面上必须显示为「未复核」（A30）。

## 9. Phase 02 本身的风险

- **契约设计得过大。** 只做 §4.2 列出的那些；用得上的字段才加。
- **新旧两套语义并存造成混淆。** 新引擎不接入运行路径，旧调度器照常工作，直到 Phase 05 切换。
- **医学复核迟迟不到位。** 核心规则不依赖医学数字；复核缺位时界面只是不带数字，功能不受影响。
- **时间与日历的坑。** 夏令时、时区、时钟回拨——用假时钟优先把这些测掉。
- **平台差异被提前引入。** Phase 02 不碰任何平台 API，所有平台相关的事留给 Phase 03。
