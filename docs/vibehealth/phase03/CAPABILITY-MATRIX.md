# Phase 03 平台能力矩阵

首次登记 2026-12-04；2026-12-05 按 T-011 的实机采样补记 win32 一列。API 有无 ≠ 事件送达。未跑授权实机探测的项不得标 supported。

| 能力 | 文档候选 | win32 本工作树 | darwin 本工作树 | 证据 |
|---|---|---|---|---|
| getSystemIdleState | win32 / darwin | **supported**（实机观察） | unverified | 2026-12-05 两段采样：活跃时 `ACTIVE_ESTIMATE`、无人操作时 `INACTIVITY_UNCERTAIN`。翻转瞬间不在采样里 |
| getSystemIdleTime | 一致性检查，不落盘 | **supported**（实机观察） | unverified | 同上；数值不输出，只在引擎内部用 |
| lock-screen / unlock-screen | win32 / darwin | unverified | unverified | fake + 注入监听；监听已注册，没有真实锁屏事件；P05 NOT_RUN |
| suspend / resume | win32 / darwin | unverified | unverified | fake + 注入监听；监听已注册，没有真实休眠事件；P06 NOT_RUN |
| user-did-resign-active | darwin | N/A（代码路径不挂） | unverified | 适配器按 platform 分支；P08 BLOCKED |
| 显式用户控制 | 双平台 | 合成 PASS | 合成 PASS | CTX-F19..F22 |
| 注入时钟 / 日历 | 双平台 | 合成 PASS | 合成 PASS | CTX-F09..F11, F17, F18 |
| task_hint | synthetic only | synthetic_only | synthetic_only | CTX-F26 |
| Linux / 远程桌面 / 多用户 | 未声明支持 | unsupported | — | 降级 UNKNOWN / 手动 |

`supported` 的依据是 [PLATFORM-VALIDATION.md](PLATFORM-VALIDATION.md) 里环境 B 的两段采样（Windows 10.0.26200，150% 缩放，Electron 45.6.1）。只覆盖这一台机器上的空闲档位；锁屏、休眠与 macOS 仍然没有任何实机事件送达。

Electron 版本目标：`package.json` 的 `45.6.1`（2026-12-05 从 `37.10.3` 升级，见 `docs/vibehealth/phase04/TEST-LOG.md`）。二进制已安装，所以：

- 空闲两项在 win32 上是 `supported`，其余仍是 `unverified`
- G35 仍未通过（P05 / P06 / P10 没有跑）
- 探测命令：`npx electron scripts/context-probe.cjs` 只打印用法；`npx electron scripts/context-probe.cjs --opt-in` 才采样。使用临时 userData，不打开真实 state.json。
- Electron 44 起不再发布 32 位 Windows 版本，macOS 最低 13；`electron` 包要求 Node 22.12 以上。
