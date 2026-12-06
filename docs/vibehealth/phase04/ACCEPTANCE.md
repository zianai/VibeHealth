# Phase 04 — 专项验收矩阵（执行记录）

日期 2026-12-04；2026-12-05 按 T-011（Phase 04 收尾）更新。命令：`npm test`（Windows 10.0.26200，Node v24.11.1，npm 11.6.2，Electron 45.6.1）。结果：**退出码 0**；旧桌宠 31、Health 107、Context 53、Companion 75，合计 **266**，0 失败、0 取消、0 跳过。

2026-12-04 的终测是 314 条，多出来的 48 条是首个增量的 `test:intervention`；它随 `src/intervention` 一起退役了（T-011），不再计入。Health、Context、Companion 三套的条数没有变。日志见 [TEST-LOG.md](TEST-LOG.md)。

证据分层——合成不能证明真实平台，引擎级联调不能证明真实界面：

| 层 | 是什么 | 能证明什么 |
|---|---|---|
| pure | 纯函数、假端口、虚拟时间 | 调度逻辑、边界、不变量 |
| engine | **真实的** Health Engine + **真实的** Context 控制器（假 OS 适配器）+ 共享写入器 | 仓库里的真实上游接口接得上、序号链连续、发布门禁生效 |
| real OS / real UI / real model | 真实操作系统、真实界面、真实模型 | 真实操作系统只跑过 Context 的隔离探测（Windows，空闲的两个档位），**没有接到 Companion 上**；真实界面、真实模型都没有做，标 BLOCKED / NOT_RUN |

状态词：PASS（有可执行断言且通过）· FAIL · BLOCKED（被外部条件挡住）· NOT_RUN（没有跑）· N/A。除特别注明外，证据都在 `test/companion/` 下，命令 `npm run test:companion`。

## CA01–CA44

| ID | 优先级 | 状态 | 证据 |
|---|---|---|---|
| CA01 | P0 | **PASS** | `purity.test.cjs`：不 require electron / fs / http 等；不读 `Date.now`；字面量全 ASCII；`reduceScheduler` 纯净且确定；全流程在 fetch / http / setTimeout 绊线下跑通，0 次外部调用 |
| CA02 | P0 | **PASS** | AS02：上游给空候选时，工作累计再大也不展示、不自产候选；状态与视图里没有 `proposal_action` |
| CA03 | P0 | **PASS**（逻辑） | AS03：release + 审核中不展示、无 prototype 回退；端口错标成可展示也不渲染；`integration.test.cjs` 里真实 release 注册表的候选带 `CLINICAL_REVIEW_PENDING`，`explain` 扣住断言。**真实医学审核 NOT_RUN** |
| CA04 | P0 | **PASS** | AS04：release 拒绝合成候选与合成任务提示，不产生任何事件 |
| CA05 | P0 | **PASS** | AS05：预留后候选被撤回 → 展示前取消、无 OFFERED；迟到的「已显示」确认被撤回并记异常 |
| CA06 | P0 | **PASS** | AS06：`reference_only` 不进计划；同一规则多个 episode 时整条规则暂不展示 |
| CA07 | P0 | **PASS** | AS07：暂停 / 退出先关门，撤回、清计时器；晚到的确认、用户操作、计时到点全部丢弃；不重开会话 |
| CA08 | P0 | **PASS** | AS08：预留后撤权 → 立即撤回、无回执；异步确认与撤权的竞态下无 OFFERED、无可见 |
| CA09 | P0 | **PASS** | AS09：锁屏 / 未知 / 无输入不确定都不展示工作提醒；睡前计划在无输入不确定下可展示；任务提示不降门槛；零 `ACTION_REPORTED` |
| CA10 | P0 | **PASS** | AS10：quiet + focus 解除 focus 后仍抑制；展示中的被撤回；解除后不补发 |
| CA11 | P0 | **PASS** | AS11：旧版 hidden + 未确认新语义 → `LEGACY_GATE_ACTIVE`，不恢复；用户确认后走托盘 |
| CA12 | P0 | **PASS** | AS12：隐藏 + 托盘授权 → 只走托盘；无授权或用户关掉托盘 → 抑制；不隐藏时只用桌宠 |
| CA13 | P0 | **PASS**（合成 + 引擎） | AS13：R06 独占、排在最前；控制路径不同步则抑制 R06 而其余照常；已处置的 occurrence 不展示。`integration.test.cjs` 用真实日历规则跑通 |
| CA14 | P0 | **PASS** | AS14：输入顺序互换结果不变；`boundary.test.cjs` 里 6 条候选的 720 种排列给出同一序列 |
| CA15 | P0 | **PASS** | AS15：一直合格却排不上的饮水提醒在预算空出时先于刚到期的用眼提醒；对照、暂停、候选不合格三种反例 |
| CA16 | P0 | **PASS** | AS16：R02 + R01 到期相差 300000ms → 一条提醒、两个候选 ID、`MOVE_WITH_EYE` |
| CA17 | P0 | **PASS** | AS17：300001ms 不合并；只有一条到期时立刻预留、不等待、只挂一个计时器；到期时间缺失不合并 |
| CA18 | P0 | **PASS** | AS18：四条同时到期 → 最多三条；预留期间新到期的不附加；episode 冲突整条规则不展示 |
| CA19 | P0 | **PASS** | AS19：默认独立；策略开关或显式偏好为真才附加；文案与回执里无剂量；从不挂到睡前计划上 |
| CA20 | P0 | **PASS** | AS20：重复对账只有一次预留；槽未关时不产生第二条 |
| CA21 | P0 | **PASS** | AS21：拒绝 / 超时 2000ms / 抛错 / 令牌、渠道、会话对不上 → 无 OFFERED、无可见、撤回；超时后同一集不自动重试 |
| CA22 | P0 | **PASS** | AS22：同一合法确认两次 → 一次 OFFERED、一次预算计数 |
| CA23 | P0 | **PASS**（合成 + 引擎） | AS23：OFFERED 被回绝 → 撤回、封锁直到 `resync()`；`integration.test.cjs` 里在真实引擎上注入一次回绝，resync 后被接受 |
| CA24 | P0 | **PASS**（引擎） | `integration.test.cjs`：真实 Context 的 WORK_INTERVAL 与调度回执同链，序号连续、ID 唯一、零回绝；会话结束后的回执本地拒绝、序号不变；Context 的门仍拒绝回执（CE41） |
| CA25 | P0 | **PASS** | AS25：三次后抑制；换观测段预算不清零；t=3600000 重新判断。`boundary.test.cjs` 钉住 3599999 / 3600000 边界 |
| CA26 | P0 | **PASS** | AS26：399999 抑制、400000 可评估；新实例 5 分钟启动冷却、无重放 |
| CA27 | P0 | **PASS** | AS27：到期前不发；最多一次自动重试；边界 60000 / 3600000；零行为回执。`integration.test.cjs` 在真实引擎上钉住：推迟不换 episode、暴露预算一毫秒不差、到期后同一集只再自动来一次 |
| CA28 | P0 | **PASS** | AS28：跳过 / 过期 / 关闭的 episode 在 1 小时后仍不再展示；44999 / 45000 边界；零 `ACTION_REPORTED` |
| CA29 | P0 | **PASS** | AS29：休眠跳变、墙钟回拨、采样缺口、换观测段都取消计时，绝不发 TIMER_FINISHED；正常到点才发 |
| CA30 | P0 | **PASS** | AS30：无候选时通用邀请、无 OFFERED、不造候选、不计预算、不问模型；受硬门闩约束；有候选时走同一条路但不计自动预算 |
| CA31 | P0 | **PASS**（合成 + 引擎） | AS31：接受 → 计时 → 到点 → 无回应，零 `ACTION_REPORTED`；`integration.test.cjs` 里真实引擎 `actions.order.length === 0` |
| CA32 | P0 | **PASS** | AS32：`duration_ms: null` 原样送出；表外的行为与属性不收；关闭提示不产生饮水；没报体积的饮水不带体积 |
| CA33 | P0 | **PASS** | AS33：同 `action_id` 幂等 / 冲突；负体积、未知属性、枚举之外本地拒绝；上游回绝时明说没保存 |
| CA34 | P0 | **PASS** | AS34：撤权 / 暂停 / 会话结束后拒绝收集与旧回执，不重开观测段 |
| CA35 | P0 | **PASS** | AS35：视图无估计量字段；`why` 原样转交 Health 的 `explain`；没有可解释的对象时明说；release 未批准不渲染 |
| CA36 | P0 | **PASS** | AS36：跳过 / 无回应 / 提前停止计时后的每一句文案过禁用词表；视图里没有评分、连续、风险字段 |
| CA37 | P0 | **PASS** | AS37：显式设置 > 已确认建议 > 默认；越界与未知键拒绝；连续跳过三次不推断任何偏好 |
| CA38 | P0 | **PASS** | AS38：三次明确反馈才有一条建议，只在打开设置时出现；未确认不改规则 / 默认 / 偏好；确认后才写 |
| CA39 | P0 | **PASS** | AS39：默认不持久化，无授权不导出；完整流程后零历史存储；删除历史清派生建议并送上游；全部删除清空偏好与账本。**「all 清空并暂停」的上游那一半由 Health 自己做**，本任务只负责送出事件 |
| CA40 | P1 | **PASS**（合成） | AS40：合法建议只在白名单模板里；未知键、超长、对不上请求、夹带工具调用等 8 种都确定性回退 |
| CA41 | P1 | **PASS**（合成） | AS41：1500ms 超时回退；撤权 / 换段 / 超时后的迟到回复不展示、不额外调用；请求未发出就作废时不调用模型 |
| CA42 | P1 | **PASS**（合成） | AS42：请求只有 8 个键、无工作内容 / 历史 / 身份；端口只能碰到 `synthetic` 与 `advise`；回复里的事件、规则、同意修改全部作废；默认关闭；release 下不调用；非 synthetic 端口挂不上 |
| CA43 | P0 | **PASS（引擎级） / BLOCKED（真实联调）** | 引擎级：`integration.test.cjs` 7 条——无 Health 不构造、无 Context fail closed、回绝后封锁、prototype 全链路、release 未批准不渲染 + 用户自设后可展示、上游自行收尾不补发、真实日历规则。**真实联调 BLOCKED**：真实操作系统信号、真实界面、真实展示确认都没有接到 Companion 上。Context 的隔离探测 2026-12-05 在 Windows 上实跑过（T-011），那是上游自己的证据，不是 Companion 的联调 |
| CA44 | P0 | **PASS** | `integration.test.cjs`：`electron/main.cjs`、`preload.cjs`、`src/scheduler.cjs` 都不引用 companion；`package.json` 的 `main` 未变；原有三套测试（legacy、health、context）都在、companion 追加在最后；没有新增依赖。2026-12-05 起同一条断言还钉住：`test:intervention` 已移除，`src/intervention` 与 `test/intervention` 不存在，开发依赖仍然只有 `electron` 一个。实测日志见 TEST-LOG.md |

## 工程门禁

| 门禁 | 状态 | 证据 |
|---|---|---|
| G41 基线 | **PASS** | HEAD `51e3d35`，分支 `main`（跟踪 `origin/main`）。动工前工作树已有 T-009 的未提交修改，先存快照 `.baseline/phase04-start-2026-12-04/` 再动工；没有覆盖、暂存、重置或提交任何既有修改。上游接口逐一核对，出入记在 [ADR-INTERFACE-DIFFERENCES.md](ADR-INTERFACE-DIFFERENCES.md)，没有不兼容到要阻塞联调的地方。2026-12-05 收尾动工前另存了一份快照 `.baseline/phase04-closeout-2026-12-04/`；HEAD 仍是 `51e3d35`，仍然没有暂存或提交 |
| G42 调度核心 | **PASS**（合成 + 引擎） | CA01–CA30 的 51 条断言全部通过；预算、冷却、TTL、推迟、合并窗口、防饥饿的精确边界在 `boundary.test.cjs`；两条性质测试（任意操作序列的不变量、各确认模式下的展示语义）通过 |
| G43 数据真实性 | **PASS**（合成 + 引擎） | CA31–CA39 全部通过；行为只来自用户的明确确认，属性不补、时长不顶替；偏好与历史默认不持久化；无授权不导出 |
| G44 模型隔离 | **PASS**（合成） | CA40–CA42 通过；`purity.test.cjs` 证明核心不 require 网络模块；仓库里没有 provider、密钥或真实模型调用 |
| G45 上游真实联调 | **PASS（引擎级） / BLOCKED（真实联调）** | 真实的 Phase 02 / 03 API、共享写入器、生命周期与 release 审核门禁都用真实引擎实测（`integration.test.cjs`、`scripts/companion-sim.cjs`）。真实操作系统信号、真实界面、真实平台上的生命周期 **BLOCKED**——Companion 没有接到任何真实 OS 信号上。上游的隔离探测 2026-12-05 在 Windows 上实跑过（空闲的两个档位），G35 仍未通过（锁屏 / 休眠没有跑） |
| G46 回归与交接 | **PASS** | 收尾后全量 266 条通过（Health、Context、Companion 三套的条数与 2026-12-04 的 314 条终测相同，少的 48 条是已退役的 Intervention）；实际源码变更见 TEST-LOG.md；Phase 05 的视图模型、启动编排、权限与迁移、真实展示确认、数据存储、模型与连接器开口项见 [PHASE05-HANDOFF.md](PHASE05-HANDOFF.md) |
| G47 正式发布前置 | **BLOCKED**（按规定） | 独立医学审核、真实 UI / 平台 / 隐私验收都未完成。本阶段不要求生产发布 |

## 没有闭环的事项

| 事项 | 状态 | 说明 |
|---|---|---|
| 真实操作系统探测 | PARTIAL | Context 的隔离探测 2026-12-05 在 Windows 上实跑过：70 秒活跃估计、596 秒无输入不确定，工作估计在无人操作的 10 分钟里没有涨。锁屏、休眠（P05 / P06 / P07）与 P10 需要一段有人操作的会话；G35 未通过；**探测结果没有接到 Companion 上** |
| 真实界面与真实展示确认 | NOT_RUN | 呈现层只有合成实现。`OFFERED` 只在可见确认之后发——这条在真实界面上还没有被证明过 |
| 真实模型、真实 Coding Agent | BLOCKED | 按指令不接入。合成端口不代表真实模型功能 |
| 偏好与历史的持久化 | NOT_RUN | 各自需要单独授权；本期只有内存实现 |
| 可用性测试 | NOT_RUN | 所有时长（45 秒、2 秒、5 分钟、3 次 / 小时、10 分钟……）都是 UX 候选，没有一个经过用户验证 |
| 医学审核 | NOT_RUN | release 下所有规则仍是「审核中」，因此什么都不展示 |
| 跨平台 | NOT_RUN | 只在 Windows 10.0.26200 上跑过 node:test 与探测；macOS / Linux 没有跑。Electron 45 已不含 32 位 Windows 版本 |
| Phase 03 的 G31–G37 | 未签收 | 上游自己的门禁还没有被签收，其中 G35 未通过 |
| 改正常启动路径的授权 | 未给 | Phase 05 把 companion 接到桌宠时需要产品负责人明确说出 |
| PD-10 节奏预设、PD-04 追问交互 | 未定 | 产品选择，本专项不替产品负责人定 |

2026-12-05 已从这张表里划掉的：

| 事项 | 结果 |
|---|---|
| `src/intervention` 是否退役 | 已按指令退役删除（T-011）。删除前的字节在本机的 `.baseline/phase04-closeout-2026-12-04/retired-intervention.tar.gz`，不入库；这些文件从未提交过，Git 里没有它们的历史 |
| Electron 37.10.3 的 2 个高危公告 | 已升到 45.6.1，`npm audit` 0 个公告。下载包的 sha256 与包内 `checksums.json` 一致；自检与截图在升级前后做了对照，见 TEST-LOG.md |
| 封锁是否应在换观测段后自动解除 | 交付包已定：只由显式 resync 解除 |

## 复核步骤

```bash
npm run test:companion     # 75 条，应当全部通过
npm test                   # 266 条，退出码 0
npm run sim:companion      # 合成仿真，退出码 0，末行「不变量：全部成立」
git status --short         # 应当看到本文档列出的改动；没有暂存或提交
```

CA43 的引擎级证据要看真实上游，可单跑：`node --test test/companion/integration.test.cjs`。
