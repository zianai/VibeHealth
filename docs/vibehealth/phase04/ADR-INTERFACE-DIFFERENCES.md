# ADR · 交付包接口与仓库真实上游的出入

日期 2026-12-04。状态：已按本记录落地，均有测试。

交付包 `02-INTERFACE-CONTRACT.md` 是在「未读取最新 GitHub 工作树」的前提下写的。动工前实测了仓库里真实的 Phase 02 / 03 接口，没有发现不兼容到要阻塞联调的地方；下面的出入都在适配器里解决，**没有修改 `src/health` 与 `src/context`**。

核对方法：读源码（`src/health/{engine,evaluator,contract,policy}.cjs`、`src/context/{controller,snapshot,bridge,policy,reducer}.cjs`），并在 `test/companion/integration.test.cjs` 里用真实引擎跑通。

## 总表

| # | 交付包写的 | 仓库里实际是什么 | 怎么解决 |
|---|---|---|---|
| 1 | HealthPort `readSnapshot()` 带 `revision` | Health 没有修订号 | 适配器用事件序号 `state.sequence`：任何一个事件进来都会让它前进 |
| 2 | ContextPort `readSnapshot()` 带修订号、时钟有效性 | Context 快照两者都没有 | 适配器在快照内容变化时递增修订号；`clock_valid` 从注入的时钟的 `clock_rollback` 补 |
| 3 | HealthPort 带 `controlsSynchronized` | 没有 | 适配器比较 Health 状态与 Context 快照里的同意与模式是否一致 |
| 4 | HealthPort `explain(candidateId)` | `explain(candidate, registry)` 收候选对象 | 适配器先在当前候选里找到对象再转交；找不到返回 null |
| 5 | 需要知道上游介入此刻是否还开着 | 没有直接暴露 | 适配器从 `state.interventions` 读出 `open_interventions` |
| 6 | 手动打开要尊重「规则已关闭」 | 候选里看不出哪些规则开着 | 适配器补 `enabled_rules` |
| 7 | 共享事件写入器「与 Phase 03 桥共用序号与 ID」 | Context 自带的 Health 端口拒绝一切回执（CE41），且用私有的 ID 工厂与 `sequence + 1` | 新增 `bridge.cjs`：同一个时钟、同一个 ID 工厂、同一个状态；Context 的 `push` 门与调度的 `submit` 门串行 |
| 8 | 快照「过期 / 无效」要挡住展示 | Context 没有「过期」字段，只有 `observation_open` 与 `candidate_gate` | 观测已停而会话仍激活时按 `CONTEXT_STALE` 处理；端口读不出来按不可用处理 |
| 9 | 旧 quiet / hidden 迁移门 | Context 用 `legacy_gate` 三个布尔表示，另在原因码里给 `LEGACY_QUIET_PAUSE` / `LEGACY_HIDDEN_PAUSE` | 两处都看：任一命中即 `LEGACY_GATE_ACTIVE` |
| 10 | 上游在暂停 / 锁屏 / 撤权后会自行收尾介入 | 确认：`endSegment` 把进行中的介入置为 `cancelled` | companion 先看 `open_interventions`：上游已经收尾就不补发注定被拒的 `CANCELLED` |
| 11 | `user_control` 来源可用于介入回执 | 契约里 `user_control` 不允许任何生命周期回执 | 生命周期回执一律走 `scheduler` 来源；`user_control` 只用于设置、同意、历史删除 |
| 12 | prototype 下的回执来源 | 契约只允许 prototype 注册表接受 `synthetic`；`scheduler` 来源两种模式都接受 | companion 在 prototype 下用 `synthetic`（与 Context 的 fixture 模式一致），release 下用 `scheduler` |
| 13 | 行为确认重试靠稳定的 `action_id` | Health 的事件指纹含序号与时间，同一事件 ID 换内容会被拒 | 重试由控制器本地去重；上游另有按 `action_id` 内容的去重 |
| 14 | HealthPort 需要 `submit() -> accepted / rejected` | 上游返回 `{ accepted, idempotent, diagnostics }` | 适配器原样返回，控制器把 `idempotent` 与「被拒」分开处理 |

## 逐条说明

### ADR-04-01 修订号由适配器补

- **背景**：交付包用修订号判断快照是否新鲜、并把它绑进预留与模型请求。
- **决定**：Health 用事件序号，Context 用适配器递增的序号。两者都只保证「同进程内单调」，不保证跨重启可比。
- **后果**：预留里记的 `health_revision` / `context_revision` 可用于诊断与对账，不能当作持久身份。
- **没有做**：没有让上游自己暴露修订号。

### ADR-04-02 共享事件写入器而不是改 Context 的端口

- **背景**：Health 状态是 Context 私有的；回执必须与信号同链。
- **决定**：新增独立的写入器，Context 控制器把它当作自己的 Health 端口使用（`getState` / `ensure` / `push` / `registry` 都在）。Context 自带的 `createHealthPort` 一行没动，CE41 仍然成立。
- **后果**：Phase 05 的宿主必须用共享写入器构造 Context 控制器，否则回执进不了同一个状态。
- **权衡**：多一个模块，换来上游零改动与一条可测的序号链。

### ADR-04-03 上游已自行收尾时不补发回执

- **背景**：暂停、锁屏、撤权、会话结束都会让 Health 的 `endSegment` 把进行中的介入置为 `cancelled`。
- **决定**：失效时先读上游的介入状态；已经不是开放状态就只撤回展示，不发 `CANCELLED`。
- **后果**：真实引擎下没有任何被回绝的回执（`integration.test.cjs` 与仿真脚本都核对这一点）。

### ADR-04-04 回执来源

- **背景**：契约的 `SOURCE_KINDS` 里 `user_control` 不含生命周期回执。
- **决定**：见总表第 11、12 条。写入器按注册表模式校验来源，不合法在本地拒绝。

### ADR-04-05 模型端口比交付包更严

- **背景**：交付包说模型建议是 P1 基础的合成接口，并写明 fake only。
- **决定**：在交付包的要求之上再加三条：只接受自报 `synthetic: true` 的端口；release 下即使打开开关也不调用；同一束候选只问一次。后两条是测试中抓到的真缺陷（采纳前重复请求、出错后无限重试）之后的修正。
- **后果**：将来接真实模型时需要显式放开这三条，并补文案审核与授权。

### ADR-04-06 交付包没有写、由执行者定的数值

| 项 | 值 | 性质 |
|---|---|---|
| 计时到点的迟到容忍 | 5000ms | 工程候选：把「进程被挂起过」与「计时器晚了几毫秒」分开 |
| 反馈建议的幅度 | 现间隔加一半，产品范围内取整 | UX 候选，未经可用性测试 |
| 防饥饿的起算点 | 第一次通过全部准入、却排不上的那一刻 | 对「waiting」的解读 |
| 下游回绝后的封锁 | 直到显式 resync，不因换观测段解除 | 对「explicit resync」的字面解读 |

## 对 Phase 05 的提醒

- 用 `createSharedEventWriter` 构造 Context 控制器，并把同一个 `idFactory` 与 `clock` 交给两者。
- `onSnapshot` 里调用 `controller.reconcile()`。采样间隔超过 15 秒会被 Context 当成缺口并换观测段，真实适配器要保持连续。
- `start` 之前的同意事件会写进一个随即被替换的临时 Health 状态（Context 的既有行为）。
- 真实呈现层的可见确认必须带令牌、会话、介入 ID、渠道与单调时间；没有确认就不算展示。
