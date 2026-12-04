# VibeHealth · Phase 02 验收矩阵（ACCEPTANCE）

| 项 | 内容 |
|---|---|
| 版本 | 1（2026-12-04） |
| 结果一句话 | **HE01–HE42 里，可以用确定性单测与设计审查验证的 40 条全部 PASS；带 E（独立医学证据审核）成分的 HE06，其 E 部分是 BLOCKED。** 没有任何一条 M（真实平台）被声称完成。G21–G26 已于 2026-12-04 由产品负责人签收（对象是提交 `ff4dcb3`） |
| 方法记号 | D=设计审查，U=确定性单测，I=合成集成，E=独立医学证据审核，M=真实平台。Phase 02 不声称完成 M 或 E |
| 状态记号 | PASS = 有真实的命令输出或文档定位；FAIL = 跑了没过；BLOCKED = 被外部条件卡住；NOT_TESTED = 没法在本阶段验证 |
| 复跑 | `npm test`（两条脚本都跑）或 `npm run test:health` |

本矩阵对应 Phase 01 的 A01–A40，不替代它们的最终验收。

## 1. HE01–HE42

「证据」一列里，`文件 : 用例数` 指该测试文件里名字带这个 HE 编号的用例数（机器统计，2026-12-04）；全部 107 条引擎用例通过，0 失败，0 跳过。

| ID | 领域 | 通过条件 | 方法 | 状态 | 证据 |
|---|---|---|---|---|---|
| HE01 | 基线 | 记录真实 HEAD / 分支 / 工作树 / Phase 01 G08；不覆盖既有改动 | D | PASS | IMPLEMENTATION-REPORT §1：分支 `zianai/VibeHealth`，HEAD `1ce2977`，工作树干净，Phase 01 门禁已签收 |
| HE02 | 隔离 | `src/health` 纯逻辑，无 Electron / DOM / 网络 / LLM / 真实个人数据 | D / U | PASS | `contract : 2`。扫描源码：不含对 electron、fs、http、child_process、DOM、`fetch`、`Date.now()`、`Math.random`、`process.env` 的引用；`require` 只有 `node:crypto` 与相对模块 |
| HE03 | 兼容 | 启动入口与旧 scheduler 行为未变；旧测试不删不弱化 | D / U | PASS | `contract : 1`；`npm run test:legacy` 31/31；`package.json` 只动了 `scripts`；运行入口与旧调度器不引用 health |
| HE04 | 注册 | 10 条来源、7 条规则可解析，ID 唯一、引用与版本有效 | U | PASS | `registry : 1` |
| HE05 | 证据 | 原始 URL、出版机构、具体主张、适用条件、限制、核查范围与日期齐备 | D | PASS（字段齐备）；内容真假未经审核 | `registry : 1`；EVIDENCE-AUDIT §2–§3 |
| HE06 | 审核 | source_checked 不等于医学审核；pending 不得被自动升级 | D / U / E | **U、D 部分 PASS；E 部分 BLOCKED** | `registry : 6`（自动降级、无日期不承认、rejected 证据拒载、清单内容哈希、数据层未批准不放行）。E：没有独立审核人 |
| HE07 | 发布 | release 缺有效批准则医学数值不可展示；原型模式显式隔离；坏规则局部降级 | U | PASS | `registry : 7` |
| HE08 | 参数 | GUIDELINE / RESEARCH_INFORMED / UX_POLICY 分离；自定义值只是偏好 | U / D | PASS | `registry : 2`；`rules` 里的 HE18 用例 |
| HE09 | 输入 | NaN、负值、错单位、坏 ID、未知事件 / 来源被拒且不变更状态 | U | PASS | `contract : 4`（43 个畸形事件逐一断言「状态一字节未变」） |
| HE10 | 时间 | 只按单调合法间隔；59.999 s / 60 s / 60.001 s 边界，不补记 | U | PASS | `time : 3` |
| HE11 | 幂等 | 重复 ID、重复序号、冲突、错序、重叠均不重复计时 | U | PASS | `time : 3` |
| HE12 | 重启 | 新 session、长 gap、墙钟回退 / 跳跃不回填代理时间 | U | PASS | `time : 3` |
| HE13 | 不确定 | 无输入 / unknown 不累计、不自动离屏，恢复不回填缺口 | U | PASS | `time : 2` |
| HE14 | 设备 | 模拟锁屏 / suspend 结束段并取消候选；唤醒新段、无假完成 | U / I | PASS | `time : 2` |
| HE15 | 模式 | quiet / focus 抑制自动展示、继续授权计时；pause 结束段 / 停止采集 | U / I | PASS | `modes : 4` |
| HE16 | 隐藏 | hidden 不自动等于 pause；旧 quiet / hide 迁移保持暂停 | U | PASS | `modes : 1`；`migration` 的 S16 |
| HE17 | 代理 | 电脑活动估计不输出真实坐姿 / 视线 / 睡眠 / 步数，缺失保持 null | U | PASS | `time : 1` |
| HE18 | R01 | 19:59.999 未到期 / 20:00 到期；参数可配；远眺独立确认 | U | PASS | `time : 1`、`rules : 2` |
| HE19 | R01 | timer_finished / skip 不计远眺；不足时长 / 未知不夸大 | U | PASS | `rules : 3` |
| HE20 | R02 | 29:59.999 未到期 / 30:00 到期；1 分钟仅重排，5 分钟满足；替代活动不计步行 | U | PASS | `rules : 3` |
| HE21 | R02 | 不适宜站立 / 走动时不强制；允许自选替代或关闭 | U / D | PASS | `rules : 3` |
| HE22 | R03 | 60 / 120 分钟独立条件；≥ 5 分钟确认离屏重排相应机会而不造远眺 / 长休息 | U | PASS | `rules : 3` |
| HE23 | R03 | 明确眼休息 ≥ 15 分钟且离屏属性才覆盖短离屏；同一 action 不重复统计 | U | PASS | `rules : 2` |
| HE24 | R04 | 主动开启、符合适用条件、工作窗口内候选 60 分钟；不暗示缺水 | U / D | PASS | `rules : 3` |
| HE25 | R04 | 自报饮水无体积可重排但 volume = null；dismiss 无饮水事件 | U | PASS | `rules : 2` |
| HE26 | R05 | 默认目标 null；只在用户确认适用时展示直接饮水参考；不是提醒 | U | PASS | `rules : 2` |
| HE27 | R05 | 限液 / 适用性未知时关闭通用目标与催饮；不补齐、不推断疾病 | U / D | PASS | `rules : 1` |
| HE28 | R06 | 计划入睡前 30 分钟；未启用 / 计划缺失 / 窗口结束均不触发 | U | PASS | `calendar : 2` |
| HE29 | R06 | 同夜去重、跨午夜、修改计划、重启最小账本不重复 | U | PASS | `calendar : 4` |
| HE30 | R06 | DST 春季缺失 / 秋季重复、换时区、墙钟回退符合契约，不补发 | U | PASS | `calendar : 8`（本机 Node 的 Intl 带 IANA 数据，夏令时用例实际执行；没有跳过） |
| HE31 | 生命周期 | candidate ID 稳定；同 episode 重复 evaluate 无副作用；禁用取消 | U | PASS | `lifecycle : 2` |
| HE32 | 回执 | offered / accepted / timer_finished / confirmed / skip 状态分离，合法转换校验 | U | PASS | `lifecycle : 4`、`rules : 1` |
| HE33 | 延迟 | snooze 只改下一展示时点；skip 重排但不抹除已知暴露 | U | PASS | `lifecycle : 2` |
| HE34 | 组合 | 多规则候选同在、标记合并族；真实合并和冷却留 Phase 04，不伪造完成 | U / I | PASS | `lifecycle : 3` |
| HE35 | 行动 | 同 action 多属性按对应规则更新、去重、不跨行为推断 | U | PASS | `lifecycle : 1`、`rules : 1` |
| HE36 | 权限 | 无授权 / 撤销 / 暂停不采代理活动，不进行后台测量 | U / I | PASS | `modes : 2` |
| HE37 | 隐私 | 默认历史不持久化；opt-in 仅最小字段；清除后不重建 | U / I | PASS | `modes : 3` |
| HE38 | 迁移 | 保留旧设置，坏数据降级、旧睡前时点不自行改为入睡时点；不改真实文件 | U | PASS | `migration : 6` |
| HE39 | 解释 | 候选 reason / evidence refs / 版本 / 质量可追溯；不自由生成医学断言 | U / D | PASS | `explain : 3` |
| HE40 | 可复现 | 场景夹具与虚拟时间测试可复现；npm test / test:health 真实结果、失败证据 | U / I | PASS | `explain : 3`；同一脚本两次运行输出逐字节相同；IMPLEMENTATION-REPORT §3 的真实输出 |
| HE41 | 边界 | Phase 03 / 04 契约及阻塞清楚；没有真实平台、临床、生产通过声明 | D | PASS | EVENT-CONTRACT §10、PHASE03-HANDOFF §3–§6、IMPLEMENTATION-REPORT §6 |
| HE42 | 交接 | 变更路径、测试数量、失败 / 跳过、待审核、回滚范围及下一专项清单 | D | PASS | IMPLEMENTATION-REPORT 全文、PHASE03-HANDOFF §2 |

说明两点，免得把设计覆盖当成测试通过：

- HE05 的 PASS 只指**字段齐备**（这是 D 类能判断的）。证据内容是否属实，没有人审核过。
- HE06 的 E 部分不是「没跑」，而是**做不了**：产品负责人尚未指定独立医学审核人（Phase 01 DECISIONS 的 PD-15）。

## 2. 场景夹具

交付包 `06-SCENARIO-FIXTURES.json` 的 16 个场景全部转成了可执行断言，映射写在 `test/health/helpers.cjs` 的 `SCENARIO_COVERAGE`，并由一个专门的用例校验「每个场景都有对应的测试文件并且在用例名里出现」：

| 场景 | 落在 |
|---|---|
| S01 远眺阈值、S07 不确定区间、S08 休眠和重启、S14 异常时钟和重复 | `time.test.cjs` |
| S02 倒计时不是行为、S03 远眺独立确认、S04 短步行、S05 离屏与远眺不能混同、S06 多属性只按真实确认覆盖、S11 饮水不造量、S12 饮水安全限制 | `rules.test.cjs` |
| S09 专注与暂停 | `modes.test.cjs` |
| S10 推迟和跳过 | `lifecycle.test.cjs` |
| S13 跨午夜日历 | `calendar.test.cjs` |
| S15 审核门禁 | `registry.test.cjs` |
| S16 旧用户迁移 | `migration.test.cjs` |

## 3. 门禁 G21–G26

| 门禁 | 工程自检 | 签收 | 签收之后仍待办 |
|---|---|---|---|
| G21 真实仓库基线与 Phase 01 文档核对，未签收列 blocker；允许纯逻辑隔离测试，不允许 runtime 接入 | PASS。交付包写作时以为 Phase 01 未签收；实际已在 2026-12-04 签收（提交 `15cc98c`）。运行入口没有接入（HE03） | **已签收** | 无 |
| G22 证据和参数 JSON 校验通过；无伪造医学批准 | PASS。种子数据零诊断；10 条证据全部 pending；没有任何 approval 被写入；带 synthetic 标记的清单被忽略 | **已签收** | 独立医学审核本身（PD-15） |
| G23 所有核心规则、时间与行为语义的自动化测试通过（HE04–HE39 按适用方式；E / M 单列） | PASS（U / I / D 部分）；E 与 M 未做 | **已签收** | E：医学审核；M：真实平台（Phase 03） |
| G24 原型回归无新增失败；环境不具备或基线失败需记录原因 | PASS。旧测试改动前后都是 31/31 | **已签收** | 无 |
| G25 数据安全、无权限与退出 / 恢复等合成测试通过，明确真实平台 / 持久化仍待做 | PASS。HE14、HE36、HE37。真实平台与持久化不在本阶段 | **已签收** | 真实平台（Phase 03）；持久化（Phase 05） |
| G26 交接文档与真实 diff 完整，Phase 03 可消费事件协议；未审批 / 独立医学审核明确为发布 blocker | PASS（文档层面）。本目录六份文档 | **已签收** | **发布 blocker：独立医学审核未完成** |

签收对象是提交 `ff4dcb338360d73aeae7f2a7082713507518b01c`。签收的是 Phase 02 工程门禁，不是医学审核、不是真实平台验证、也不是发布许可。签收之后追加的登记性修订不在签收范围内。

## 4. 明确没有声称的

- 没有声称任何规则有医学有效性：所有证据 pending。
- 没有声称支持任何真实平台：全部是合成事件与虚拟时钟。
- 没有声称 Phase 04 的合并、冷却、时机选择已经实现：引擎只输出候选与可否展示。
- 没有声称持久化已经实现：只有一个内存端口（`effects`）。
