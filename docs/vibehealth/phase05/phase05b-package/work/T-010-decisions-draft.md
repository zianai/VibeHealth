# T-010 Phase 05B 决策记录草案

## 1. Quiet Atelier 精确视觉基线批准

- Question: Quiet Atelier 是否成为 Phase 05B 生产 UI 的批准视觉基线。
- Decision: 是。产品负责人于 2026-12-05 在收到针对 Phase 05B 视觉基线的明确确认问题后回复“我认可”。
- Subject: `sha256:f611af097dbe6ae83b6b71d1b3b8d20203ab0476556604f0de4377207f16b7f0`
- Subject ref: `design/vibehealth/phase05/visual-evidence/manifest.json`
- Scope: Quiet Atelier 视觉方向、颜色/字体职责、Today/Plan/Evidence/Settings/Quick Panel/Desktop Companion 六个视图的视觉版式与整体视觉语言。
- Not decided: PD-01/02/03/04/07/12/13/16 等交互/数据策略；医学审核；真实引擎接入；平台支持；公开分发权利。
- Authority: direct human instruction, 2026-12-05.

## 2. Phase 05B 实施授权

- Question: 是否可将已批准视觉基线落实为本地 Electron 生产 UI。
- Decision: 可以，限于 T-010 task.yaml 的明确 scope。此授权包括新增主窗口、导航、Quick Panel UI 和最小权限 IPC；不包括 Health/Context/Companion 真实接线、医学参数变更、数据历史、云服务、发布、commit 或 push。
- Subject: `work/active/T-010-phase05b-production-ui/task.yaml`
- Authority: 当前对话中用户对“批准后进入 Phase 05B 生产 UI 重构”的明确确认。

## 3. 对 T-008 / T-009 保护路径的有界处理

- Question: Phase 03/05A 任务中的 UI 路径保护是否阻止 Phase 05B。
- Decision: 当前产品负责人已明确授权 Phase 05B。仅允许 T-010 task.yaml scope 中列出的 `electron/main.cjs`、新建 `electron/app-preload.cjs`、`src/app.*`、`src/app/**`、`src/panel.*`、必要的 `package.json` scripts、测试与 Phase 05 文档被修改。`src/health/`、`src/context/`、`src/scheduler.cjs`、`src/pet.*`、角色素材、字体、`electron/figure.cjs`、`electron/icon.cjs`、`package-lock.json` 仍受保护。
- Condition: Codex 必须按 AGENTS.md 和协议验证器核实该有界覆盖是否合法；若存在不可调和的协议冲突，停止受影响写入并报告，不得绕过保护。

## 4. 引擎接入门禁

- Health: 只读 evidence metadata；临床审核 pending，禁止展示未经审核医学数字与真实候选提醒。
- Context: G35 真实 OS 验证仍 BLOCKED；UI 显示 UNKNOWN / NOT_CONNECTED，不启动真实 OS adapter。
- Companion: Phase 04 实际代码尚未存在；不展示 AI chat 或模型状态。
- Legacy scheduler: 保持当前生产来源，settings/defaults/state semantics 不变。

## 5. Git / 外部效果

- 不 commit、不 push、不建 PR、不 Release、不发布。
- 不 reset、clean、stash 或覆盖已有改动。
- 如需切换分支或创建 worktree，先核对当前工作区；未经额外授权不得覆盖或切换有未提交修改的工作区。
