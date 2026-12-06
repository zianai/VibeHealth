# Phase 03 平台验证记录

协议见交付包 `06-PLATFORM-RUNBOOK.md`。本文件是执行记录，不是把 runbook 当成已经跑过。

**runbook 不在仓库里**，P01–P14 的判定标准无从对照。下表的 ID 沿用首次登记时的说明文字；2026-12-05 的补记按那段说明对应，未必等于 runbook 的原意。

## 环境 A：首次登记

| 项 | 值 |
|---|---|
| 日期 | 2026-12-04 |
| HEAD | `ff4dcb338360d73aeae7f2a7082713507518b01c` |
| 分支 | `zianai/VibeHealth` |
| Node | v24.13.0 |
| Electron 二进制 | 未安装 |
| 用户 opt-in | 无 |
| 真实 state.json | 未打开 |

## 环境 B：Phase 04 收尾时的补记（T-011）

| 项 | 值 |
|---|---|
| 日期 | 2026-12-05（本地，UTC+8）。采样在 2026-12-04T16:08Z–16:21Z |
| HEAD | `51e3d35afd413d9fc8e2048f8820041d7bd6f66b`（`main`），工作树有未提交的 Phase 04 改动。`src/context` 与 `scripts/context-probe.cjs` 没有改过 |
| 系统 | Windows 10.0.26200 x64；两块显示器；缩放 150%（AppliedDPI 144） |
| Node / npm | v24.11.1 / 11.6.2 |
| Electron | 45.6.1。下载包的 sha256 `e7677a96d51a3c6f4eb6b3d9fc68600f50720e31b9d9ce2f5afab1bbe091348d` 与包内的 `checksums.json` 一致 |
| opt-in 依据 | 产品负责人的指令「按照你的建议推进，并完成未闭环的事项，完成 Phase 05 进入条件」。**这是执行者的解读**：原话里没有「同意采样」四个字。采样只读系统空闲状态、监听锁屏与休眠事件，不读键盘内容、窗口标题或屏幕 |
| 运行方式 | 无人值守。命令在后台运行，到时由执行者按可执行文件路径结束进程 |
| 人工动作 | 无。没有锁屏、没有休眠、没有改系统时区 |
| 真实 state.json | 未打开。输出里 `userData_is_temp: true`、`real_state_json_opened: false` |
| 原始输出 | `.baseline/phase04-closeout-2026-12-04/probe-{dry-run,opt-in,session2}.log`。只在本机，不入库 |

## P01–P14

| ID | 2026-12-04 | 2026-12-05 补记 | 说明 |
|---|---|---|---|
| P01 | BLOCKED | 已执行，判定待 runbook | 「无 Electron 二进制，无 opt-in」这两个前提都不再成立；命令跑了三次（见下）。按 runbook 算不算通过，仓库里没有依据 |
| P02 | BLOCKED | 已执行，判定待 runbook | 同上 |
| P03 | BLOCKED | PARTIAL | 默认阈值 300 秒下，实机看到了两个稳态：`ACTIVE_ESTIMATE`（会话 1）与 `INACTIVITY_UNCERTAIN`（会话 2）。翻转的那一刻不在采样里；短阈值没有跑 |
| P04 | BLOCKED | BLOCKED | 本轮没有新增实机证据 |
| P05 | BLOCKED | NOT_RUN（需人工会话） | 锁屏与解锁的监听已注册（`listeners: 4`），但没有人锁过屏 |
| P06 | BLOCKED | NOT_RUN（需人工会话） | 同上，没有休眠过 |
| P07 | BLOCKED | NOT_RUN（需人工会话） | 同上 |
| P08 | BLOCKED | BLOCKED | 没有 macOS 实机；Windows 上本来就是 N/A |
| P09 | BLOCKED | BLOCKED | 没有新增 |
| P10 | BLOCKED | BLOCKED | 没有新增 |
| P11 | NOT_RUN | NOT_RUN | 10 分钟内拍间距 5000–5017ms、`gap_count` 恒为 0。这只说明期间没有卡顿，不是卡顿处理的证据 |
| P12 | NOT_RUN | NOT_RUN | 没有改系统时区 |
| P13 | NOT_RUN | NOT_RUN | probe 不输出 CPU / RSS，没有可比测量 |
| P14 | NOT_RUN | 已执行，判定待 runbook | probe 实跑了三次。没有抓包，「无网络」仍然只是代码审查的结论 |

**G35：仍未通过。** P05、P06、P10 没有跑。合成测试不能替代它们。

## 采样会话

两次会话的 `probe_start` 相同：`platform: win32`、`electron: 45.6.1`、`idle_state: supported`、`idle_time: supported`、`lock_events` / `suspend_events` / `login_session: unverified`、`task_hint: synthetic_only`、`userData_is_temp: true`、`real_state_json_opened: false`。

| 会话 | 起（UTC） | 最后一拍 | 拍数 | `device_state` | `estimated_work_ms` | `bounded_unknown_ms` |
|---|---|---|---|---|---|---|
| 1 | 16:08:30Z | 70133ms | 14 | `ACTIVE_ESTIMATE` × 14 | 0 → 65115，每拍 +5001–5016 | 恒为 0 |
| 2 | 16:11:45Z | 596017ms | 119 | `INACTIVITY_UNCERTAIN` × 119 | 恒为 0 | 0 → 591004，每拍 +5001–5017 |

两次共有的：

- 拍间距 5000–5017ms；`gap_count` 恒为 0；`listeners` 恒为 4；`pollCalls` 与拍数一致；`blockers` 始终为空。
- `actual_sitting_ms`、`actual_screen_gaze_ms` 始终为 `null`。
- 输出里出现过的字符串只有十个：`probe_start`、`tick`、`win32`、`45.6.1`、`ACTIVE_ESTIMATE`、`INACTIVITY_UNCERTAIN`、`supported`、`unverified`、`synthetic_only`、`NOT_RUN`。没有标题、路径或原始输入。
- 会话之间状态翻转过：会话 1 全程是活跃估计，会话 2 第一拍就是无输入不确定。翻转那一刻不在采样里。
- **两次都没有 `probe_stop`。** 两次都是执行者从外部强制结束进程的，探测没有机会自己收尾，会话 2 因此停在 596 秒。在终端里按 Ctrl+C 能不能让它正常收尾并打出 `probe_stop`，没有试过。
- `probe_start` 里的 `probe_status: NOT_RUN` 是适配器里的固定值，不反映这一次是否在采样。

能说的：真实的 Windows 空闲信号确实驱动了 Context 的两个档位；无人操作的 10 分钟里，工作估计一分钟也没有涨，时间全部进了未知。不能说的：锁屏、休眠、翻转瞬间、其它平台。

## 探测命令

```
npx electron scripts/context-probe.cjs
npx electron scripts/context-probe.cjs --opt-in
npx electron scripts/context-probe.cjs --opt-in --save
```

默认无 `--opt-in` 立即退出且不调用 powerMonitor。`--save` 只写临时目录里的脱敏摘要。

前两条在本机跑过：第一条只打印用法，退出码 0；第二条见上。`--save` 没有跑。

要把 P05 / P06 / P07 补上，需要一段有人操作的会话：采样运行期间锁屏再解锁一次（P05），睡眠再恢复一次（P06），两者各做一遍之后再看叠加（P07）。执行者不会替人锁屏或让电脑睡眠。
