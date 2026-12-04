# T-007 决策记录

只记下游工作依赖、且代码与 Git 解释不了的选择。条目格式照项目记忆协议。

## 按建议定下的两条产品决定

- Question: Phase 02 启动前必须有答案的 PD-06（工具链边界）与 PD-09（范围切分），以及 Phase 01 签收之后修订的提交方式。
- Decision: 都取 Phase 01 交接件里的建议。PD-06：维持零依赖的 CommonJS 加 `node:test`。PD-09：把单条介入的生命周期与设置迁移的纯映射纳入 Phase 02；多规则合并、估计的实现、界面与文件迁移留给后续阶段。提交方式：Phase 00 调研一笔、签收登记与文档同步一笔。
- Subject or revision: Phase 01 的 `docs/vibehealth/phase01/DECISIONS.md` 与 `PHASE02-HANDOFF.md`（提交 `0803fdb`、`1ce2977`）。
- Scope and conditions: 只对「文档里没有要求」的事项生效。DECISIONS 第 4 节里文档已有明确要求或选项的产品选择，不因这句话自动定为建议项。
- Not decided: PD-05（平台优先级）、PD-15（独立医学审核人）、其余 PD 各条。
- Authority or source: direct human instruction，2026-12-04，「如果文档里没有要求，那就按照你的建议来」。

## Phase 02 开发授权与边界

- Question: 是否开始 Health Engine 的实际代码开发，边界在哪。
- Decision: 开始。按交付包 `07-CODEX-PROMPT.md` 执行：新增纯逻辑引擎，不改桌宠运行入口；不提前做真实 OS 感知、Agent、视觉重构、云端服务；不伪造健康数据、测试结果或审核记录；未经医学审核的参数不作为正式医学建议发布；保护既有 Git 修改，不擅自提交、推送、发布。
- Subject or revision: 交付包 `VibeHealth-Phase02-Health-Engine.zip`（8 个文件，sha256 以 `6bbdbae3` 开头）。
- Scope and conditions: 授权的是代码开发，不是发布、不是 Phase 03。Phase 03 需要另行下达指令。
- Not decided: Phase 03 的启动；Phase 02 产出的提交与推送；医学审核人。
- Authority or source: direct human instruction，2026-12-04。

## 由 Phase 02 交付包规定、引擎照此实现的三条

- Question: Phase 01 里挂着的 PD-03（记录的范围）、PD-04（完成确认的力度）、PD-16（睡眠提醒怎么设）。
- Decision: 以交付包的规定为准。PD-03：默认不持久化行为历史；开启后只把自报行动的最小字段交给存储端口；跳过、推迟、关闭不进历史。PD-04：计时结束不等于确认，无响应是未知；Phase 02 不做任何追问。PD-16：用户自设计划入睡时点，提前量可配；由起床时间反推的方案没有做。
- Subject or revision: Phase 02 交付包的 `01-ENGINE-SPEC.md` §4、§5、§7 与 `04-EVENT-CONTRACT.md`。
- Scope and conditions: 这是「交付包有要求」的情况，不属于「按建议」。交互层面的细节（要不要追问、怎么追问）仍未定。
- Not decided: PD-04 的交互细节（Phase 04 之前）；PD-03 是否与设置页既有承诺逐字对齐（Phase 05 之前）。
- Authority or source: direct human instruction（要求严格按交付包执行）加上交付包本身。

## Phase 02 门禁签收

- Question: Phase 02 的六条门禁 G21–G26 是否通过，Phase 02 能否结项。
- Decision: 通过。产品负责人于 2026-12-04 签收了 G21–G26。Phase 02 Health Engine 专项据此结项。
- Subject or revision: 签收对象是提交 `ff4dcb338360d73aeae7f2a7082713507518b01c`（分支 `zianai/VibeHealth`，已推送 origin）时的 Phase 02 产出：`src/health/`、`test/health/`、`docs/vibehealth/phase02/` 六份文档、T-007 任务与决策记录。同日在签收之后追加的登记性修订不在签收范围内。
- Scope and conditions: 签收的是 Phase 02 的工程门禁。它不等于医学审核完成，不等于真实平台已验证，也不等于下达启动 Phase 03 的指令。PD-05（平台优先级）与两条感知决定（手动计时模式、无输入阈值）仍挡在 Phase 03 启动之前。
- Not decided: PD-05；手动计时模式怎么做；无输入 5 分钟是否作为默认 UX 参数；PD-15；是否安装 Electron 二进制。
- Authority or source: direct human instruction，2026-12-04，原话「签收 G21–G26」。
