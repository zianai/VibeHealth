# T-006 决策记录

只记下游工作依赖、且代码与 Git 解释不了的选择。条目格式照项目记忆协议；正文不重复任务记录里已有的范围与验收。

## Phase 01 门禁签收

- Question: Phase 01 的八条门禁 G01–G08 是否通过，Phase 01 能否结项。
- Decision: 通过。产品负责人于 2026-12-04 签收了 G01–G08，原话是「我签收确定当前完成的阻塞项」。Phase 01 产品定义专项据此结项。
- Subject or revision: 签收对象是提交 `15cc98cac63be7b191306d8297531bcb8378f47e`（分支 `zianai/VibeHealth`）时的五份文档——`docs/vibehealth/phase01/` 下的 PRD、ACCEPTANCE、BASELINE-AUDIT、DECISIONS、PHASE02-HANDOFF。同日下午在签收之后追加的登记性修订（登记本次签收、接入 Phase 00 调研）不在签收范围内。
- Scope and conditions: 签收的是 Phase 01 的文档，针对的是当天的阻塞项。它不构成对 DECISIONS §4 里任何一条产品选择（PD-01 至 PD-17）的答复，也不是启动 Phase 02 或推送远端的指令。
- Not decided: PD-06（Phase 02 的工具链边界）与 PD-09（Phase 02 的范围切分）仍挡在 Phase 02 启动之前；PD-15（指定独立医学审核人）未定；四个提交是否推送未定。
- Authority or source: direct human instruction，2026-12-04，会话中产品负责人的原话。指代明确——此前一份报告请其签收的正是 G01–G08。

## Phase 00 调研作为信源线索

- Question: PRD 的 R01–R09 与 DECISIONS 的 MR-00 至 MR-07 都挂在 Phase 00 的 H01–H20 上，而 Phase 00 调研不在交付包里，仓库里也没有。
- Decision: 以产品负责人于 2026-12-04 提供的「VibeHealth：桌面健康助手医学循证调研 V1.0」为准，照录落入 `docs/vibehealth/phase00/MEDICAL-EVIDENCE-RESEARCH.md`。它是 H01–H20 编号与信源定位信息的出处。
- Subject or revision: 会话中提供的文本，原文成文于 2026-12-03。落地时只做了排版规范化（去掉链接跟踪参数与网站图标、引用角标改写为文字、卡片改列表、饮水表提成一列），内容未改。
- Scope and conditions: 只作线索。原文自述未经独立医学专家审核、部分论文只核查了摘要；它给出的数值、效应量与文献定位都没有被本项目核对。医学类参数在独立复核通过之前仍是「未复核」，界面不带医学出处的数字。
- Not decided: 独立医学审核人是谁（PD-15）；调研与 PRD 的八处差异如何取舍（DECISIONS PD-16、PD-17、PS-15、MR-05）。
- Authority or source: direct human instruction，2026-12-04，「Phase00可以参考如下」。
