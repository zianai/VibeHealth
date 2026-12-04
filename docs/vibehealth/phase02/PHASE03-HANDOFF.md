---
task_ref: "work/active/T-007-health-engine/task.yaml"
subject: "worktree:97e1d6a4b7739d83b6d69d738d35ed0ef14b272a1749f872af46c3b7aff5456d"
subject_ref: ""
subject_paths:
  - "src/health/actions.cjs"
  - "src/health/calendar.cjs"
  - "src/health/clock.cjs"
  - "src/health/contract.cjs"
  - "src/health/data/evidence.json"
  - "src/health/data/rules.json"
  - "src/health/engine.cjs"
  - "src/health/evaluator.cjs"
  - "src/health/exposure.cjs"
  - "src/health/index.cjs"
  - "src/health/migration.cjs"
  - "src/health/policy.cjs"
  - "src/health/registry.cjs"
  - "test/health/calendar.test.cjs"
  - "test/health/contract.test.cjs"
  - "test/health/explain.test.cjs"
  - "test/health/fixtures/scenarios.json"
  - "test/health/helpers.cjs"
  - "test/health/lifecycle.test.cjs"
  - "test/health/migration.test.cjs"
  - "test/health/modes.test.cjs"
  - "test/health/registry.test.cjs"
  - "test/health/rules.test.cjs"
  - "test/health/time.test.cjs"
  - "package.json"
  - "docs/vibehealth/phase02/ENGINE-SPEC.md"
  - "docs/vibehealth/phase02/EVENT-CONTRACT.md"
  - "docs/vibehealth/phase02/EVIDENCE-AUDIT.md"
  - "docs/vibehealth/phase02/ACCEPTANCE.md"
  - "docs/vibehealth/phase02/IMPLEMENTATION-REPORT.md"
  - "work/active/T-007-health-engine/task.yaml"
---

# VibeHealth · Phase 03 交接（PHASE03-HANDOFF）

| 项 | 内容 |
|---|---|
| 版本 | 1（2026-12-04） |
| 性质 | Phase 02 → Phase 03（Context Engine）的交接件；同时是项目记忆协议里 T-007 的交接记录 |
| 状态 | Phase 02 已实现、已测试、已提交并推送。G21–G26 已于 2026-12-04 签收（对象 `ff4dcb3`）。Phase 03 **没有获准启动**；还差 PD-05、PD-18、PD-19 与 Electron 二进制 |
| 配套 | [ENGINE-SPEC.md](ENGINE-SPEC.md) · [EVENT-CONTRACT.md](EVENT-CONTRACT.md) · [EVIDENCE-AUDIT.md](EVIDENCE-AUDIT.md) · [ACCEPTANCE.md](ACCEPTANCE.md) · [IMPLEMENTATION-REPORT.md](IMPLEMENTATION-REPORT.md) |

## 1. 这份文件是什么

它是离开者的陈述。接手的人应当对照仓库核实，不要把它当作权威、批准或验证结论。文件头的 YAML 是项目记忆协议的交接元数据：`subject` 绑定引擎源码、数据、测试、`package.json`、Phase 02 其余五份文档与任务记录的精确内容；**本文件自身不在绑定范围内**。签收登记使这些文件离开了 `60daed2`，所以暂时改绑为工作树摘要。提交后再改绑到新提交。

## 2. 交接状态

### 2.1 已完成

- `src/health/`：11 个零依赖的 CommonJS 模块，2480 行；`data/` 下是原样落入的两份 seed 数据。
- `test/health/`：107 条用例，全部虚拟时间与合成事件，0 失败 0 跳过；交付包的 16 个场景全部有可执行断言。
- 旧测试 31/31，断言未改；桌宠运行入口没有接入引擎。
- Phase 02 的六份文档；任务记录 `work/active/T-007-health-engine/`。

### 2.2 未完成

- 独立医学审核：10 条证据全部 pending，审核人未指定。
- 真实平台的任何东西：OS 信号、真实时钟、系统时区、权限。
- 持久化、Phase 04 的调度、界面。

### 2.3 工作区状态

- 分支 `zianai/VibeHealth`，worktree 在 `C:\Users\loctek\orca\workspaces\护眼精灵桌宠\VibeHealth`。
- Phase 02 三笔提交：`91020bc`（引擎与测试）、`60daed2`（规格、验收、决策同步）、本文件所在的第三笔（交接绑定与任务记录）。本文件头的 `subject` 绑定 `60daed2`。stash 为空。
- 产品负责人已授权把 Phase 00/01 的本地提交与本次三笔一起推送到 origin。主检出没有碰。
- 本 worktree 没有安装 Electron 二进制。

### 2.4 实际做过的检查

| 检查 | 结果 |
|---|---|
| `npm test`（Node v24.13.0） | 退出码 0。旧测试 31/31，引擎测试 107/107，0 跳过 |
| 改动前的前测 | 同一 HEAD 的代码，31/31 |
| 证据来源的 HTTP 复查 | 4 条可达且关键措辞相符；6 条无法核实（403、拦截页、证书错误）。不是医学审核 |
| 项目记忆校验器 | 焦点模式通过；`--full` 仍只有 T-002、T-003 的两个既有错误 |
| `npm run selftest`、`npm run shot`、`npm start` | **没有运行**：会开窗动桌宠，且本 worktree 没有 Electron 二进制 |

### 2.5 不翻聊天就不知道的上下文

- `src/health/*.cjs` 的字符串字面量里不能出现中文。`tools/build-font.cjs` 会把 `src/` 下 js/cjs 字符串字面量里的汉字收进桌宠字体子集，一旦出现，原有字体测试就红。中文只在 JSON 数据里；有专门的测试守着。
- 交付包原件在本机 `D:\Users\loctek\Downloads\VibeHealth-Phase02-Health-Engine.zip`，仓库外。`src/health/data/` 的两份 JSON 与它逐字节相同，`test/health/fixtures/scenarios.json` 也是。
- 开发中测试抓到过 5 个真问题（IMPLEMENTATION-REPORT §4）。其中「触发依据名抄错」是注册表新加的校验抓到的——那条校验值得留着。
- 凡是会开窗、移动光标或注入输入的命令，在用户正在使用这台机器时不要跑；要跑先问。

### 2.6 风险

- 把 `release` 模式当成可用。证据全部 pending，发布门禁关着。
- 以为审核清单能证明审核发生过。它只能证明内容没被改过（EVIDENCE-AUDIT §5）。
- 把合成测试当成平台验证。锁屏、睡眠、夏令时都只是模拟事件与 Node 自带的时区数据。
- 文档里的行数与用例数取自 2026-12-04，代码一动就会过时。

### 2.7 接手后的第一步

1. 等 PD-05、PD-18、PD-19 的答复，以及是否安装 Electron 二进制。
2. 本文件头的 `subject` 在签收登记落盘后改绑为当前工作树摘要；提交后再改绑到新提交。
3. §3 的进入条件满足后，为 Phase 03 建任务记录，把平台优先级写进它的范围，再把恢复焦点指过去。

## 3. Phase 03 进入条件

**以下五条全部满足之前不开始 Phase 03。**

| # | 条件 | 现状 |
|---|---|---|
| EC-1 | 产品负责人对 Phase 02 的 G21–G26 做工程签收 | 满足：2026-12-04 签收，对象是提交 `ff4dcb3` |
| EC-2 | 平台优先级有答案（Phase 01 DECISIONS 的 PD-05）。建议：Phase 03 先做 Windows——逐像素穿透等行为是按 Windows 实测调出来的，有基础 | 未决（建议已写入 DECISIONS PD-05） |
| EC-3 | Phase 02 产出已提交 | 满足：已提交到本地分支 `zianai/VibeHealth`，产品负责人已授权推送 |
| EC-4 | 获准安装 Electron 二进制。真实信号测试必须在真实应用进程里跑，纯 Node 测不了 | 未安装；需要用户同意 |
| EC-5 | 两条 Phase 03 的产品决定：手动计时模式怎么做（PD-18）；无输入阈值 5 分钟是否作为默认的 UX 参数（PD-19） | 未决（建议已写入 DECISIONS） |

不挡进入、但要在 Phase 03 期间推进的：独立医学审核人（PD-15）。它挡的是任何带医学出处的数字，不挡感知本身。

## 4. Phase 03 要交付什么

把各平台的真实信号翻译成 [EVENT-CONTRACT.md](EVENT-CONTRACT.md) 的事件，并**真实验证**下列各项。模拟信号必须明确标注，不能当成平台支持。

1. **采样与区间**：`WORK_INTERVAL` 必须连续、有界、首尾相接、`to_ms` 等于事件的 `monotonic_ms`。采样间隔要小于 60 秒的工程上限，并留出余量；要实测 Windows 定时器的实际粒度（T-004 记录过主进程定时器最快约 15.6 毫秒一拍）。
2. **锁屏、睡眠、唤醒**：对应 `LOCKED_OR_SUSPENDED`；唤醒后发新的事件，不要试图补上中间的时间。要实测 `powerMonitor` 的 `lock-screen`、`unlock-screen`、`suspend`、`resume` 在各平台的表现与顺序。
3. **无输入阈值**：达到阈值（候选 5 分钟，UX 参数）后发 `INACTIVITY_UNCERTAIN`。它不是「离开了」，也不是「休息了」。
4. **权限与撤回**：`CONSENT_CHANGED`。撤回之后适配器必须真的停止采集，而不是只在界面上关掉开关。
5. **暂停**：`pause` 期间适配器不产生任何 `WORK_INTERVAL`。
6. **时钟**：提供一个真实时钟，满足 `clock.cjs` 的接口约定（单调时间 + 墙钟）。要处理系统时间被改、时区被改、休眠后单调时钟的行为。
7. **时区**：决定用 Node 自带的 IANA 数据（`createIntlZoneResolver`，已实现，测试覆盖夏令时）还是操作系统的日历，并实测两者在目标平台是否一致；还要决定如何得知用户当前的时区。

**Phase 03 不能做的**：把活跃或不活跃等同于盯屏、离屏、久坐；把键鼠活动当成真实坐姿；读取窗口标题、按键内容或屏幕；接入引擎到运行入口（那是 Phase 05）。

## 5. Phase 03 可以直接用的东西

- `test/health/helpers.cjs` 的 `createHarness()`：现成的合成事件装置。Phase 03 的适配器测试可以对照它产出的事件形状。
- `health.reduce` / `health.evaluate`：契约不变。适配器只需要会发事件，不需要理解规则。
- `src/health/clock.cjs`：时钟接口的形状。`createVirtualClock` 是测试用的；真实时钟照同样的方法名实现即可。
- `src/health/calendar.cjs`：`createIntlZoneResolver()`。环境不认识某个时区时 `supported()` 返回 false，`resolveLocal` 返回 `unresolvable`，引擎不会触发睡前提醒。

## 6. 已知限制与交给 Phase 03 定的事

| # | 事项 | 现状 |
|---|---|---|
| 1 | 手动计时模式（`authorized_work_proxy_or_manual` 里的「manual」） | 没有实现。没有工作代理授权时，所有工作类规则都不累计 |
| 2 | pause 期间用户主动记录一次休息 | 引擎一律拒绝 `ACTION_REPORTED`。需要一条「用户明确操作」的路径，等 Phase 03 / Phase 04 定 |
| 3 | 暂停期间是否真的停止采集 | 引擎侧已拒绝；适配器侧待 Phase 03 实测 |
| 4 | 墙钟回退后的恢复 | 本会话内日历规则不再自动提示，没有恢复路径。是否要一个用户手动触发入口，Phase 05 定 |
| 5 | 观测段结束清空预算 | 按交付包规定实现。锁屏一分钟与锁屏一小时同等对待；要不要区分，是产品问题 |
| 6 | `INACTIVITY_UNCERTAIN` 期间到期的候选 | 保留、可读，但设备不在观测状态时是否展示，Phase 04 定 |

## 7. 依赖与阻塞

| 类别 | 阻塞项 | 谁来解 |
|---|---|---|
| 产品决定 | PD-05 平台优先级；PD-18 手动计时；PD-19 无输入阈值 | 产品负责人 |
| 医学 | 审核人未指定；E02、E03、E04、E06、E08、E09 六条来源本次无法核实 | 产品负责人（PD-15）与审核人 |
| 环境 | Electron 二进制未安装；没有 macOS 真机与签名配置 | 需要用户同意安装；设备由产品负责人提供 |
| 仓库 | 校验器对 T-002、T-003 的两个既有错误 | 由人决定何时修 |
| 发布 | `release` 模式的医学数值输出在审核完成前不可用 | 审核流程 |
