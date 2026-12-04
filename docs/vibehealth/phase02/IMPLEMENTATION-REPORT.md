# VibeHealth · Phase 02 工程交付报告（IMPLEMENTATION-REPORT）

| 项 | 内容 |
|---|---|
| 日期 | 2026-12-04 |
| 专项 | Phase 02 — Health Engine V1.0 健康决策引擎开发 |
| 执行者 | Claude Code（agent）。本报告是它的自述，不是独立审核 |
| 交付包 | `VibeHealth-Phase02-Health-Engine.zip`（8 个文件，sha256 `6bbdbae3…f197a`），按其中的 `07-CODEX-PROMPT.md` 执行 |
| 结果一句话 | **引擎、数据、107 条测试与六份文档已完成。** 旧测试改动前后都是 31/31。医学审核、真实平台、持久化、界面都没有做，也没有声称做了。产品负责人已授权分三笔提交并推送 |

## 1. 基线（HE01）

| 项 | 值 |
|---|---|
| 远程 | `https://github.com/zianai/eye-care-sprite.git`（与交付包一致） |
| 分支 / HEAD | `zianai/VibeHealth` @ `1ce2977e15cf2557d5083c810929412044fa2409` |
| 工作树 | 开始时干净：无未提交修改、无未跟踪文件、stash 为空 |
| `src/scheduler.cjs` blob | `2a8405a670a1a01e8d31bf708f8905dffdc1b817`，与交付包 §2 记录的一致 |
| 入口 | `package.json` 的 `main` 仍是 `electron/main.cjs` |
| Phase 01 门禁 | G01–G08 已于 2026-12-04 由产品负责人签收（提交 `15cc98c`）。交付包 README 以为 Phase 01 未签收，这是它写作时的信息差，不是冲突 |
| 产品决定 | PD-06、PD-09 已由产品负责人按建议定下（「文档里没有要求的，按建议来」） |

## 2. 真实的工程变更

全部是新增，唯一的既有文件改动是 `package.json` 的 `scripts`。

| 路径 | 变更 | 说明 |
|---|---|---|
| `src/health/*.cjs`（11 个文件，2480 行） | 新增 | 纯逻辑引擎：契约、时钟、日历、注册表、策略、暴露计时、行动语义、求值、状态机、迁移、接口 |
| `src/health/data/evidence.json`、`rules.json` | 新增 | 交付包的 seed 数据**原样**落入（sha256 与 zip 内文件相同） |
| `test/health/*.test.cjs`（9 个文件，1979 行） | 新增 | 107 条用例 |
| `test/health/helpers.cjs`、`fixtures/scenarios.json` | 新增 | 测试装置（也是交付包要求的「最小模拟消费端」）与 16 个场景的夹具 |
| `package.json` | 修改 3 行 | `test` 拆为 `test:legacy` 与 `test:health`；`main`、依赖、其他脚本未动 |
| `docs/vibehealth/phase02/`（6 个文件） | 新增 | 本目录 |
| `docs/vibehealth/phase01/DECISIONS.md` | 修改 | 登记 PD-06、PD-09 已定，PD-03、PD-04、PD-16 由 Phase 02 交付包规定 |
| `work/active/T-007-health-engine/` | 新增 | 任务记录、决策记录、交接 |
| `project/state.yaml` | 修改 2 行 | 恢复焦点指向 T-007 |

**没有碰的**：`electron/`、`src/scheduler.cjs`、桌宠的渲染端、字体与立绘、`package-lock.json`、原来的三个测试文件、用户数据。没有安装或升级任何依赖。没有提交、推送或发布。

## 3. 测试：实际命令与输出

环境：Windows 10 Pro 10.0.19045，Node v24.13.0，npm 11.17.0，Node 自带 ICU 77.1 / tzdata 2025b。

```
> npm test
> npm run test:legacy && npm run test:health

> node --test test/scheduler.test.cjs test/figure.test.cjs test/bubble-font.test.cjs
ℹ tests 31    ℹ pass 31    ℹ fail 0    ℹ cancelled 0    ℹ skipped 0    ℹ todo 0    ℹ duration_ms 269.3132

> node --test test/health/time.test.cjs … test/health/explain.test.cjs
ℹ tests 107   ℹ pass 107   ℹ fail 0    ℹ cancelled 0    ℹ skipped 0    ℹ todo 0    ℹ duration_ms 1523.0559
```

`npm test` 退出码 0。改动前的前测（同一个 HEAD 的代码）：`npm test` 31 条通过 31，耗时约 175 毫秒。没有跳过任何用例；依赖 IANA 时区数据的 7 条用例在本机实际执行（`Intl` 认识 `America/New_York`；换到不带时区数据的运行时它们会如实报跳过，而不是假通过）。

续作复核（同一工作树，2026-12-04 稍后，上一会话因限额中断后重跑）：退出码 0。旧测试 31/31（132.75 ms），引擎测试 107/107（544.77 ms），0 失败、0 跳过。

按文件：

| 文件 | 条数 | 覆盖 |
|---|---|---|
| `time.test.cjs` | 14 | HE10–HE14、HE17、HE18；S01、S07、S08、S14 |
| `modes.test.cjs` | 10 | HE15、HE16、HE36、HE37；S09 |
| `rules.test.cjs` | 22 | HE18–HE28；S02–S06、S11、S12 |
| `lifecycle.test.cjs` | 11 | HE31–HE35；S10 |
| `calendar.test.cjs` | 14 | HE28–HE30；S13 |
| `registry.test.cjs` | 17 | HE04–HE08；S15 |
| `contract.test.cjs` | 7 | HE02、HE03、HE09 |
| `migration.test.cjs` | 6 | HE38；S16 |
| `explain.test.cjs` | 6 | HE39、HE40 |

测试全部用虚拟时间与合成事件：40 分钟的虚拟工作在真实时间里几毫秒跑完，有专门的用例断言「没有真的等」。没有任何用例读取个人数据或真实 `state.json`。

逐条状态见 [ACCEPTANCE.md](ACCEPTANCE.md)。

## 4. 开发过程中测试抓到的真问题

如实记录，因为它们说明测试不是摆设：

1. 「删除全部数据」后，会话累计的代理时长没有被清零。已修：删除全部时整份暴露记录清零。
2. 已批准但缺审核日期的证据会触发 `TypeError`。已修：降回 pending 并给诊断。
3. 注册表没有校验适用性条件名与触发依据名。已补：不认识的值在载入时拒载。补这条校验时它立刻抓到了我自己抄错的一个触发依据名。
4. `config.rules` 在「全部删除」后是空对象，与其他状态的形状不一致。已修：每条已载入规则始终有一条设置。
5. 会话里第一次登记时区被误当成「换时区」，导致防重复窗口被错误启用。已修。

## 5. 回归影响

对现有原型：**零**。引擎没有被任何运行入口引用（HE03 有测试守着）。`npm test` 现在先跑原来的 31 条，再跑新的 107 条；原来的断言一条没改。

## 6. 明确没有做、也没有声称的

- **独立医学审核**：10 条证据全部 pending，没有审核人（PD-15）。`release` 模式的医学数值输出不可用。
- **真实平台**：没有任何 OS 信号接入。锁屏、睡眠、唤醒、无输入都只是合成事件。
- **持久化**：只有内存里的 `effects`。原子落盘、备份、迁移的实际执行是 Phase 05。
- **Phase 04 的调度**：合并、冷却、时机选择、最多一条提醒，都没有实现；引擎只给候选。
- **界面**：没有改任何界面，也没有写任何面向用户的新文案。
- **R07–R09**：没有实现。
- `npm run selftest`、`npm run shot`、`npm start`：没有运行（会开窗动桌宠，且本 worktree 没有安装 Electron 二进制）。
- 审核清单的真实性：引擎只能校验内容没被改过，不能证明清单出自医学审核人（EVIDENCE-AUDIT §5）。

## 7. 回滚范围

引擎是纯新增。回滚 = 删除 `src/health/`、`test/health/`、`docs/vibehealth/phase02/`、`work/active/T-007-health-engine/`，把 `package.json` 的 `scripts.test` 改回原来的一行，`project/state.yaml` 的恢复焦点改回 T-006，撤销 `docs/vibehealth/phase01/DECISIONS.md` 的几处状态更新。应用本身不受任何影响。

## 8. 未闭环事项

| # | 事项 | 归属 |
|---|---|---|
| 1 | 指定独立医学审核人；10 条证据逐条审核；E02、E03、E04、E06、E08、E09 六条本次连页面都没能核实 | 产品负责人（PD-15）与审核人 |
| 2 | 审核清单的签署方式：现在只有内容哈希与角色字段，无法证明来源 | Phase 06 之前 |
| 3 | 6 条证据的原文核对（PubMed 三篇只有摘要且本次访问不到） | 审核人 |
| 4 | 真实 IANA 时区的来源：测试用的是 Node 自带的 ICU 数据，操作系统日历与时区检测未验证 | Phase 03 / Phase 05 |
| 5 | 手动计时模式（`authorized_work_proxy_or_manual` 里的「manual」）没有实现：没有工作代理授权时规则不累计 | Phase 03 / Phase 05 定方案 |
| 6 | 用户主动休息在 pause 期间的手动记录路径没有实现：pause 下 `ACTION_REPORTED` 一律拒绝 | Phase 04 / Phase 05 |
| 7 | 记忆校验器 `--full` 对 T-002、T-003 的两个既有错误 | 由人决定何时修 |
| 8 | 产品负责人已授权分三笔提交并推送到 origin（2026-12-04） | 进行中 |
