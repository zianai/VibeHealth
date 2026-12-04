# Phase 03 平台能力矩阵

日期：2026-12-04。API 有无 ≠ 事件送达。未跑授权实机探测的项不得标 supported。

| 能力 | 文档候选 | win32 本工作树 | darwin 本工作树 | 证据 |
|---|---|---|---|---|
| getSystemIdleState | win32 / darwin | unverified（适配器已接线，未实机） | unverified | 注入 powerMonitor 的单元测试；无 Electron 二进制 |
| getSystemIdleTime | 一致性检查，不落盘 | unverified | unverified | 同上 |
| lock-screen / unlock-screen | win32 / darwin | unverified | unverified | fake + 注入监听；P05 BLOCKED |
| suspend / resume | win32 / darwin | unverified | unverified | fake + 注入监听；P06 BLOCKED |
| user-did-resign-active | darwin | N/A（代码路径不挂） | unverified | 适配器按 platform 分支；P08 BLOCKED |
| 显式用户控制 | 双平台 | 合成 PASS | 合成 PASS | CTX-F19..F22 |
| 注入时钟 / 日历 | 双平台 | 合成 PASS | 合成 PASS | CTX-F09..F11, F17, F18 |
| task_hint | synthetic only | synthetic_only | synthetic_only | CTX-F26 |
| Linux / 远程桌面 / 多用户 | 未声明支持 | unsupported | — | 降级 UNKNOWN / 手动 |

Electron 版本目标：package.json `37.10.3`。本 worktree **没有安装 Electron 二进制**，因此：

- 能力列保持 `unverified`，不是 `supported`
- G35 BLOCKED
- 探测命令（需用户明确 opt-in，且先安装 Electron）：`npx electron scripts/context-probe.cjs` 只打印用法；`npx electron scripts/context-probe.cjs --opt-in` 才采样。使用临时 userData，不打开真实 state.json。
