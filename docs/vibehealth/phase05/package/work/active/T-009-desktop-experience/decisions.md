# T-009 决策记录

## Phase 05A 启动授权与范围

- Question: 是否启动 VibeHealth Phase 05 Desktop Experience。
- Decision: 开始 Phase 05A 设计基线与原型；不自动授权生产 UI 改造。
- Subject or revision: 用户直接指令“Phase 05 — Desktop Experience 桌面体验与品牌视觉重构”。
- Scope and conditions: 交付 IA、视觉候选、原型与真实渲染证据；生产 UI 修改必须等产品负责人批准精确 baseline subject，并核验 Phase 04 实际接口。
- Not decided: Quiet Atelier 是否成为最终视觉方向；主窗口与设置整合；旧用户语义迁移；PD-01/02/07/12/13/14。
- Authority or source: direct human instruction, 2026-12-04。

## 现有视觉资产保护

- Question: 是否重新绘制桌宠角色或替换当前视觉资产。
- Decision: 本轮不重绘、不替换；原型使用鲸尾标记占位，生产 UI 应复用现有 `src/poses/` 资源。
- Subject or revision: 仓库 T-001/T-002/T-003/T-005 任务记录、`src/sprite.js` 与 `electron/icon.cjs`。
- Scope and conditions: 新增角色姿态需另行逐张审阅；T-002 中 stretch 与 stand 保持静态。
- Not decided: 未来是否增加 thinking/listening 等新姿态。
- Authority or source: current project baseline; no new human approval claimed。

## 工程实施门禁

- Question: 当前是否可以把三个引擎接入桌面 UI。
- Decision: 不可以在本轮假设 Phase 04 已存在。仓库当前有 Health/Context 代码但 README 说明未接启动路径；未发现 Phase 04 Companion Agent 实际代码。Phase 05A 仅设计/原型。
- Subject or revision: 2026-12-04 公开仓库只读审计，HEAD `51e3d35afd413d9fc8e2048f8820041d7bd6f66b`。
- Scope and conditions: 若 Codex 执行时 HEAD/文件状态变化，以当前 Git 与项目记忆为准并记录差异。
- Not decided: Phase 04 实施时间与是否允许真实引擎接线。
- Authority or source: repository code, README, `project/state.yaml`, T-008 handoff。
