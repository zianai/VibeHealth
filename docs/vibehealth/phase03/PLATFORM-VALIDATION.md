# Phase 03 平台验证记录

协议见交付包 `06-PLATFORM-RUNBOOK.md`。本文件是执行记录，不是把 runbook 当成已经跑过。

## 环境

| 项 | 值 |
|---|---|
| 日期 | 2026-12-04 |
| HEAD | `ff4dcb338360d73aeae7f2a7082713507518b01c` |
| 分支 | `zianai/VibeHealth` |
| Node | v24.13.0 |
| Electron 二进制 | 未安装 |
| 用户 opt-in | 无 |
| 真实 state.json | 未打开 |

## P01–P14

| ID | 状态 | 说明 |
|---|---|---|
| P01 | BLOCKED | 无 Electron 二进制，无 opt-in |
| P02 | BLOCKED | 同上 |
| P03 | BLOCKED | 合成 CTX-F05 覆盖语义；短阈值实机未跑 |
| P04 | BLOCKED | 合成 CTX-F23/F24 覆盖语义 |
| P05 | BLOCKED | 锁屏实机未跑 |
| P06 | BLOCKED | 休眠实机未跑 |
| P07 | BLOCKED | 锁+休眠叠加实机未跑 |
| P08 | BLOCKED | 无 macOS 实机；Windows 为 N/A |
| P09 | BLOCKED | 合成 CTX-F19/F20/F21 覆盖语义 |
| P10 | BLOCKED | 合成 CTX-F22 覆盖语义 |
| P11 | NOT_RUN | 合成 CTX-F04 覆盖 >15s 缺口；无实机事件循环卡住 |
| P12 | NOT_RUN | 合成 CTX-F17/F18；未改用户系统时区 |
| P13 | NOT_RUN | 合成 20 次 start/stop；CPU/RSS 无可比测量 |
| P14 | NOT_RUN | 代码审查无网络；probe 未实跑 |

G35：BLOCKED。合成测试不能替代 P05/P06/P10。

## 探测命令（用户授权后）

```
npx electron scripts/context-probe.cjs
npx electron scripts/context-probe.cjs --opt-in
npx electron scripts/context-probe.cjs --opt-in --save
```

默认无 `--opt-in` 立即退出且不调用 powerMonitor。`--save` 只写临时目录里的脱敏摘要。
