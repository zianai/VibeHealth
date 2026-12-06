# VibeHealth Phase 05B — Desktop Experience Production UI Implementation

**状态：视觉基线已获产品负责人批准；生产 UI 实施专项待 Codex 执行。**

## 1. 本轮批准记录

产品负责人于 **2026-12-05（Asia/Shanghai）** 明确回复“我认可”，批准 Quiet Atelier 作为 VibeHealth Phase 05B 的视觉基线。

批准对象绑定到 Phase 05A 原型的不可变视觉证据清单：

- Repository：`zianai/VibeHealth`
- Candidate manifest：`approved-reference/design/vibehealth/phase05/visual-evidence/manifest.json`
- **Approved baseline subject：`sha256:f611af097dbe6ae83b6b71d1b3b8d20203ab0476556604f0de4377207f16b7f0`**
- 该 SHA-256 是对 `manifest.json` 文件本身计算所得；不得修改该文件后仍沿用此 subject。

## 2. 交付包内容

- `docs/01-BASELINE-APPROVAL.md`：精确批准范围及不包含的决定。
- `docs/02-PHASE05B-IMPLEMENTATION-SPEC.md`：生产 UI 架构与实施规范。
- `docs/03-SCREEN-DATA-CONTRACTS.md`：Today / Plan / Evidence / Settings / Quick Panel 的数据与交互契约。
- `docs/04-ENGINE-INTEGRATION-BOUNDARIES.md`：Health / Context / Companion 的真实接入门禁。
- `docs/05-MIGRATION-AND-ROLLBACK.md`：旧设置兼容、回滚与风险边界。
- `docs/06-ACCEPTANCE.md`：42 项验收与 8 项工程门禁。
- `docs/07-CODEX-PROMPT.md`：可直接交给 Codex 的执行指令。
- `work/T-010-task-draft.yaml`：Phase 05B 工程任务草案。
- `work/T-010-decisions-draft.md`：任务决策记录草案。
- `work/IMPLEMENTATION-REPORT-TEMPLATE.md`：Codex 实施报告模板。
- `approved-reference/`：已批准的 Phase 05A 原型、原始截图、manifest 和设计规范。

## 3. 关键工程事实

本次最后一次只读核验的 GitHub 默认分支 HEAD 为 `51e3d35afd413d9fc8e2048f8820041d7bd6f66b`（2026-12-04）。Codex 必须在执行前重新检查 HEAD、`git status`、`project/state.yaml`、`AGENTS.md` 与任务记录。

当前已知边界：

- 仓库已有 `src/health/` 和 `src/context/`，但它们尚未接入正常桌宠启动路径。
- Phase 03 G35 真实操作系统验证仍为 BLOCKED；不得展示真实工作暴露或医学干预候选。
- 仓库尚未发现 Phase 04 Companion Agent 实际代码、接口、测试和 handoff。
- 当前生产体验仍由 `src/scheduler.cjs` 驱动；其既有默认值与 quiet/hidden 语义必须保持。
- T-002 至 T-005 仍是 `awaiting-human-review`；本次批准 Quiet Atelier 不等于这些旧任务的独立现场验收通过。

因此本阶段可以实现新的主窗口、导航、设置界面和 Quick Panel；引擎数据只能使用真实可用的旧版调度器状态或明确的 UNKNOWN / NOT_CONNECTED 占位。不得伪造 Health / Context / Companion 已运行。

## 4. 执行边界

本次授权的是本地、可回滚的 Phase 05B 生产 UI 工程实施。**没有授权 Git commit、push、PR、Release、生产发布或真实 OS opt-in 探测。** 不新增依赖，不修改 `package-lock.json`，不改医学规则、Health/Context 领域代码或角色素材。

## 5. 如何使用

1. 在 Codex 的 VibeHealth 项目工作空间中新建 `Phase 05B — Production UI Implementation` 会话。
2. 附上本 ZIP。
3. 完整复制 `docs/07-CODEX-PROMPT.md`。
4. 若 Codex 发现工作区脏、任务协议冲突、路径保护冲突或需要切换分支，应先报告并停止受影响写入，不得清理、stash、reset 或覆盖现有改动。
