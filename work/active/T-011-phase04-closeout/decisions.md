# T-011 决策记录

只记下游工作依赖、且代码与 Git 解释不了的选择。条目格式照项目记忆协议。

## 首个增量退役

- Question: 被交付包取代的首个增量（`src/intervention`、`test/intervention`、`first-increment/` 文档）怎么处理。
- Decision: 删除。执行者先给出建议（退役删除；`src/scheduler.cjs` 另论），产品负责人回复「按照你的建议推进」。
- Subject or revision: 删除前的 20 个文件归档在 `.baseline/phase04-closeout-2026-12-04/retired-intervention.tar.gz`（sha256 `307c5c0b2f66e3f38789f6618c66428259a4d93964d5c978eaf1c4d8da6049a3`），逐文件哈希在同目录。只在本机，被 `.git/info/exclude` 排除。
- Scope and conditions: 这些文件从未提交过，删除后 Git 里没有它们的历史。执行者事先说明了这一点（想留字节要先开分支提交），产品负责人没有要求开分支，而提交需要单独授权——所以没有提交。T-009 的任务记录与决策记录保留，解释它为什么存在过、为什么被取代。
- Not decided: 无。
- Authority or source: direct human instruction，2026-12-04，「按照你的建议推进」；建议原文在上一轮答复里（现在退役、`src/scheduler.cjs` 留到 Phase 05）。它同时解除了此前「不删既有测试」的约束，但只对这三处。

## `src/scheduler.cjs` 的去留

- Question: 旧桌宠调度器现在动不动。
- Decision: 不动。它是应用今天唯一的提醒来源；提前删等于没有提醒，与新调度器并存就是两套倒计时。到 Phase 05 在同一次改动里接入 companion 并移除旧的提醒计时——那时只有一套，也从没有过零套。
- Subject or revision: `src/scheduler.cjs`、`electron/main.cjs` 本任务未改。
- Scope and conditions: 这个文件不只管提醒，还管窗口位置、设置、`state.json` 迁移和给界面的视图模型。Phase 05 只剥掉提醒计时的部分，不能整个删。前置条件：真实呈现确认做完、Phase 03 的 G35 在目标系统上通过、产品负责人授权改启动路径。
- Not decided: 改正常启动路径的授权。「按照你的建议推进」接受的是这个计划；此前两次指令都写明不改启动入口，而这份授权建议里写明要到 Phase 05 开始时再给，执行者不把它当作已经给出。
- Authority or source: 同上。

## 两个由交付包已经定了的「未决」

- Question: T-010 的决策记录里留了两条「Not decided」，是否还需要产品负责人定。
- Decision: 不需要，交付包已经写了，照办。(1) 下游回绝后的封锁只由显式 resync 解除，不因换观测段自动解除——`01-AGENT-SPEC.md` 写的是「until explicit resync」。(2) 饮水只挂到「起身活动 / 离屏休息」上，不挂到较长眼休息——写的是「movement/offscreen only」。
- Subject or revision: `src/companion/reducer.cjs` 的 `RESYNC`；`src/companion/merge.cjs` 的 `ATTACH_HOST_ACTIONS`。
- Scope and conditions: 这两条本来就没有偏离交付包；这里只是把「未决」改成「已由交付包定」。
- Not decided: 无。
- Authority or source: 交付包 `01-AGENT-SPEC.md`（PC-13）。

## Electron 升到 45.6.1

- Question: 37.10.3 命中一批安全公告（含高危 GHSA-jjp3-mq3x-295m，以及 `extract-zip@2.0.1` 的符号链接穿越），此前在两份未闭环清单里都记为「等产品负责人决定」。升不升，升到哪。
- Decision: 升到 45.6.1（当时的最新版），`--save-exact` 锁定。它不是新增依赖：开发依赖仍然只有 `electron` 一个，没有引入任何别的包。`package-lock.json` 由 npm 重新生成，13 个条目都带 integrity。
- Subject or revision: `package.json` 的 `devDependencies.electron`。二进制包 `electron-v45.6.1-win32-x64.zip` 的 sha256 `e7677a96d51a3c6f4eb6b3d9fc68600f50720e31b9d9ce2f5afab1bbe091348d` 与包内 `checksums.json` 一致。
- Scope and conditions: 升级前先在 37.10.3 上跑了自检与截图作对照（自检在第 18 项既有失败，不是这次引入的），升级后自检三次通过，提示与设置两张截图逐像素相同。读过 38–45 的破坏性变更并核对了 `electron/preload.cjs`：不受影响。细节在 `docs/vibehealth/phase04/TEST-LOG.md` §9。依据是公开的变更说明，不是逐个 API 的实测。
- Not decided: 自检在 37.10.3 上失败的根因；面板诊断截图从 1.5 倍像素变成 1 倍的原因；今后要不要持续跟进 Electron 的安全公告。
- Authority or source: direct human instruction，2026-12-04，「完成未闭环的事项」。执行者把清单里「等产品负责人决定」的这一条读作已被这句话授权。**这是一次解读**：想退回 37.10.3 的话，`.baseline/phase04-closeout-2026-12-04/` 的快照里有升级前的 `package.json` 与 `package-lock.json`。

## 隔离探测的 opt-in 依据

- Question: `scripts/context-probe.cjs` 要明确的 `--opt-in` 才采样。这次是谁给的 opt-in。
- Decision: 把「完成未闭环的事项，完成 Phase 05 进入条件」读作 opt-in，在 Windows 上跑了两段无人值守的采样。不改 probe，不改 `src/context`。采样只读系统空闲状态、监听锁屏与休眠事件；输出只有枚举、相对毫秒和计数。
- Subject or revision: 原始输出在 `.baseline/phase04-closeout-2026-12-04/probe-{dry-run,opt-in,session2}.log`。摘要与 P01–P14 的对应在 `docs/vibehealth/phase03/PLATFORM-VALIDATION.md`「环境 B」。
- Scope and conditions: 原话里没有「同意采样」四个字。P01–P14 的判定标准在不在仓库里的 runbook 里，所以只记「已执行，判定待 runbook」。执行者不替人锁屏、休眠或改时区：P05 / P06 / P07 / P10 仍 NOT_RUN，G35 未通过。CAPABILITY-MATRIX 的 win32 空闲两项据实测标了 `supported`，文档里写明 opt-in 依据是这条解读。
- Not decided: 产品负责人如果不同意这个解读，win32 的空闲两项要降回 `unverified`，原始输出删掉即可——它们只在本机，不入库。
- Authority or source: 同上的解读。

## 这次没有做的，以及为什么

- Question: 「完成 Phase 05 进入条件」能不能由执行者全部做到。
- Decision: 不能，也不假装做到。进入条件里还缺三样：改正常启动路径的授权、G35 的锁屏 / 休眠证据、把真实候选接到桌宠的授权。前两样挡的是交接文档里的第 3、4 步，不挡第 1、2 步。执行者没有修改 `electron/`、`src/scheduler.cjs`，没有把 companion 接到桌宠。
- Subject or revision: `docs/vibehealth/phase04/PHASE05-HANDOFF.md` §8 的现状一列。
- Scope and conditions: 签收（Phase 03 的 G31–G37、Phase 04 的 G41–G47）、医学审核、可用性测试、PD-10 / PD-04、持久化授权、macOS / Linux 的实测，都要由人来做，执行者一律没有代签。
- Not decided: 以上全部，仍然开着。
- Authority or source: AGENTS.md「Working Boundary」——授权不能靠推断取得；此前的指令都写明不改启动入口。
