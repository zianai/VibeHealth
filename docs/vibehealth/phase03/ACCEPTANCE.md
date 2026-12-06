# Phase 03 — 验收矩阵（执行记录）

日期：2026-12-04。命令：`npm test`（Node v24.13.0）。结果：legacy 31、health 107、context 53，全部通过，0 跳过。前测（改动前）同样 31+107 通过。

证据分层：pure / adapter(fake) / bridge(release Health + fake OS 标 os_signal) / real OS。合成不能证明真实平台。

2026-12-05 有一段实机采样，带〔补〕的行按它更新，依据见文末与 [PLATFORM-VALIDATION.md](PLATFORM-VALIDATION.md)。这不是签收。

| ID | 状态 | 证据 |
|---|---|---|
| CE01 | PASS | HEAD `ff4dcb3`，分支 `zianai/VibeHealth`，dirty 仅为既有 T-007 签收文件；未 stash/reset/commit |
| CE02 | PASS | Phase 02 `src/health` 齐全；G21–G26 已签收；契约差异见 T-008 决策（self_reported WORK_INTERVAL 与 os_signal CALENDAR_CHANGED 失败闭合） |
| CE03 | PASS | `test/context/purity.test.cjs` |
| CE04 | PASS | `electron/main.cjs` 未引用 context；`test:legacy` 仍跑原三文件；新增 `test:context` |
| CE05 | PASS | `test/context/policy.test.cjs` |
| CE06 | PASS | fake：无授权不 start；electron 注入：app 未 ready 抛错 |
| CE07 | PASS（映射） / PARTIAL（实机）〔补〕 | 注入 powerMonitor 返回 idle；2026-12-05 在 Windows 实机上看到 `ACTIVE_ESTIMATE` 与 `INACTIVITY_UNCERTAIN`，翻转瞬间没有采到，其它平台未测 |
| CE08 | PASS | CTX-F02 |
| CE09 | PASS | CTX-F02 |
| CE10 | PASS | CTX-F03、F04 |
| CE11 | PASS | CTX-F05 |
| CE12 | PASS | CTX-F05 |
| CE13 | PASS | CTX-F06 |
| CE14 | PASS | CTX-F07 |
| CE15 | PASS | adapter 单定时器 |
| CE16 | PASS | CTX-F08 |
| CE17 | PASS | CTX-F09 |
| CE18 | PASS | CTX-F10、F11 |
| CE19 | PASS | CTX-F04、F28 |
| CE20 | PASS（合成） / NOT_RUN（实机 P05，需人工锁屏）〔补〕 | CTX-F12 |
| CE21 | PASS（合成） / NOT_RUN（实机 P06，需人工休眠）〔补〕 | CTX-F13 |
| CE22 | PASS（合成） / NOT_RUN（实机 P07，需人工会话）〔补〕 | CTX-F14 |
| CE23 | PASS（合成） | CTX-F12、F13 |
| CE24 | PASS（代码路径） / BLOCKED（实机 P08） | darwin 才挂 login-session 监听；Windows 不挂 |
| CE25 | PASS | CTX-F16 |
| CE26 | PASS | CTX-F10、F17；live 桥接不发非法 os_signal CALENDAR_CHANGED |
| CE27 | PASS | CTX-F18 |
| CE28 | PASS | CTX-F19；live Health 仍累计 |
| CE29 | PASS | CTX-F20 |
| CE30 | PASS | CTX-F21；pause 后 listeners=0 |
| CE31 | PASS | CTX-F22；revoke 后 adapter 拒绝对旧 generation 投递 |
| CE32 | PASS | CTX-F21、F22 |
| CE33 | PASS | CTX-F23、F24 |
| CE34 | PASS | CTX-F24 |
| CE35 | PASS | 构造器与 `buildEnvelope` 拒绝 self_reported WORK_INTERVAL |
| CE36 | PASS | 信封通过 `health.contract.validateEvent` |
| CE37 | PASS | 无 SESSION_BEGIN 的控制不打开观测流 |
| CE38 | PASS | CTX-F25 |
| CE39 | PASS | fixture 禁止 release；live 禁止 prototype |
| CE40 | PASS | CTX-F26 |
| CE41 | PASS | 禁止清单 + 快照 actual_* 恒 null |
| CE42 | PASS | CTX-F05 coverage_ratio |
| CE43 | PASS | 静态扫描 + probe 设计 |
| CE44 | PASS（设计） / 已实跑（win32）〔补〕 | probe 用 mkdtemp；2026-12-05 实跑三次：空跑只打印用法、退出码 0；两段采样都是 `userData_is_temp: true`、`real_state_json_opened: false` |
| CE45 | PASS | 20 次 start/stop |
| CE46 | NOT_RUN | 无可比 CPU/RSS；代码未注册 powerSaveBlocker |
| CE47 | PARTIAL〔补〕 | 见 CAPABILITY-MATRIX；win32 的空闲两项有实机依据后才标 supported，其余仍 unverified；macOS 未测 |
| CE48 | PASS | `PHASE04-HANDOFF.md` |

## 工程门禁

| 门 | 状态 | 说明 |
|---|---|---|
| G31 Baseline & protection | PASS | CE01–04；未改启动路径；未提交 |
| G32 Core correctness | PASS | 纯测试与夹具全部通过 |
| G33 Privacy & lifecycle | PASS（合成/适配器） | 真实采集仍需 G35 |
| G34 Actual Health compatibility | PASS（契约） | release Health + live os_signal + fake OS；临床门闩仍关闭。合成源联调不算。真实 OS 事件未进入 Health |
| G35 Real platform | 未通过〔补〕 | 2026-12-05：二进制已装、采样已跑，win32 的空闲两项有实机证据；P05 / P06 / P10 仍 NOT_RUN，需要一段有人操作的会话 |
| G36 Resource & regression | PARTIAL | 回归 PASS；性能预算 NOT_RUN |
| G37 Handoff & scope | PASS | 文档齐；临床审核仍 pending；无生产发布 |

Phase 04 可在 G31–G33、G37 通过且 G34 契约已对齐的前提下，用合成夹具开发独立调度。在 G35 通过且真实联调可用之前，不得接上真实候选展示。

## 2026-12-05 补记（T-011）

- 上表是 2026-12-04 在 HEAD `ff4dcb3` 上的执行记录。补记只改了带〔补〕的六行（CE07、CE20–CE22、CE44、CE47）和 G35；其余行没有重跑，也没有变。
- 实机采样的环境、opt-in 依据与原始输出见 [PLATFORM-VALIDATION.md](PLATFORM-VALIDATION.md)「环境 B」；[CAPABILITY-MATRIX.md](CAPABILITY-MATRIX.md) 的 win32 一列同步更新。
- 采样是无人值守的两段：70 秒活跃估计、596 秒无输入不确定。没有锁屏，没有休眠，没有改时区。锁屏与休眠要有人亲手做一遍才算。
- G31–G37 仍然没有被签收。
- 同日回归：在 HEAD `51e3d35`（工作树含未提交的 Phase 04 改动，Electron 45.6.1）上 `npm test` 退出码 0，`test:context` 仍是 53 条。
