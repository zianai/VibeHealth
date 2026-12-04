# T-008 决策记录

只记下游工作依赖、且代码与 Git 解释不了的选择。条目格式照项目记忆协议。

## Phase 03 开发授权与边界

- Question: 是否开始 Context Engine 的实际代码开发，边界在哪。
- Decision: 开始。按交付包 `07-CODEX-PROMPT.md` 执行：新增独立上下文模块，不改桌宠运行入口；不提前做真实 Coding Agent、Companion、视觉重构、云端服务；不把键鼠活动等同于久坐或真实用眼；不采集键盘内容、代码、截图或未授权个人数据；不伪造测试或平台结果；保护既有 Git 修改，不擅自提交、推送、发布。
- Subject or revision: 交付包 `VibeHealth-Phase03-Context-Engine.zip`（8 个文件，sha256 `54f41d6428a335e50f9a3eb4a83ad234a48ba97ac1a9b8711402a6d023fac572`）。
- Scope and conditions: 授权的是代码开发，不是发布、不是 Phase 04。真实 OS 探测需要另一次明确 opt-in。提交与推送见后一条。
- Not decided: 是否安装 Electron 二进制；是否授权实机 P01–P14。
- Authority or source: direct human instruction，2026-12-04，正式进入 Phase 03 并要求严格遵循交付包。

## Phase 03 提交与推送

- Question: Phase 03 产出以及仍未入仓的 Phase 02 签收登记能否提交并推送。
- Decision: 可以。提交到本地分支 `zianai/VibeHealth` 并推送 origin。不打版本号、不发 GitHub Release、不进入 Phase 04。
- Subject or revision: 当前工作树的 Phase 03 源码、测试、文档、T-008 记录，以及 T-007 的 G21–G26 签收登记。
- Scope and conditions: 授权的是这份专项入仓，不是生产发布，不是医学审核完成，不是真实平台已验证。
- Not decided: 是否安装 Electron；是否跑 P01–P14；是否启动 Phase 04。
- Authority or source: direct human instruction，2026-12-04，原话「先帮我提交 / 推送 Phase 03」。

## 由 Phase 03 交付包规定的三条产品决定

- Question: Phase 01 里挂着的 PD-05（平台优先级）、PD-18（手动计时）、PD-19（无输入阈值）。
- Decision: 以交付包为准。PD-05：Windows 优先，macOS 同契约独立验证。PD-19：无输入默认 300 秒进入 `INACTIVITY_UNCERTAIN`，这是 UX 参数不是医学阈值。PD-18：用户可显式开始/结束工作会话（`user_control` SESSION_BEGIN/END）；「仍在工作」声明仅向前生效 10 分钟，且只留在 Context 本地快照。Health Engine 契约不允许 `user_self_report` 的 `WORK_INTERVAL`，不得改源喂入，失败闭合。无 OS 能力时的手动提醒模式留给 Phase 04/05。
- Subject or revision: Phase 03 交付包 `01-CONTEXT-SPEC.md` §3–§6、`03-SIGNAL-POLICY.json`、`02-EVENT-BRIDGE.md`。
- Scope and conditions: 这是「交付包有要求」的情况。PD-01 的产品偏好界面仍待 Phase 05；本阶段只实现旧 quiet/hidden 暂停语义的失败闭合门闩。
- Not decided: PD-01 的设置项文案与升级说明；PD-15 医学审核人。
- Authority or source: direct human instruction（要求严格按交付包执行）加上交付包本身。

## Health 契约对齐时的失败闭合

- Question: 交付包示例把时区变化标成 `os_signal` 的 `CALENDAR_CHANGED`，并把「仍在工作」标成可能的 `user_self_report` `WORK_INTERVAL`。现行 Health 契约是否允许。
- Decision: 以现行 `src/health/contract.cjs` 的 `SOURCE_KINDS` 为准，不改医学契约。`CALENDAR_CHANGED` 只从 `user_control` 发出（显式时区/计划变更）；OS 检测的墙钟/时区异常只结束观测段，新会话的 `SESSION_BEGIN.payload.zone` 带上当前时区。`WORK_INTERVAL` 只从 `os_signal`（或测试夹具的 `synthetic`）发出，且 `device_state` 必须是 `ACTIVE_ESTIMATE`。空闲/边界区间只在 Context 本地计入 `bounded_unknown_ms`。
- Subject or revision: `src/health/contract.cjs` `SOURCE_KINDS` 与 `src/health/exposure.cjs` `assessWorkInterval`。
- Scope and conditions: 不把不兼容的值私自转换。G34 用 fake 适配器、live `os_signal`、release 注册表做契约联调；真实 OS 事件仍受 G35 阻塞。
- Not decided: 是否在后续阶段扩展 Health 契约以接受非 active 的覆盖率区间。
- Authority or source: 交付包「以真实 contract + tests 对齐并留档」加上现行代码。
