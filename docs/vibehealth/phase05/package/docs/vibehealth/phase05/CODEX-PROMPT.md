# Codex Prompt — Phase 05A Design Baseline

正式进入 **VibeHealth Phase 05A — Desktop Experience 视觉基线与交互原型专项**。

先完整读取仓库 `AGENTS.md`、`project/state.yaml`、当前 `active_task` T-008 的 `task.yaml` / `decisions.md` / current handoff，以及 Phase 01 PRD / DECISIONS / BASELINE-AUDIT、Phase 02/03 的规格与验收文档。检查当前 Git branch、HEAD、status、未提交修改和 protected paths。

本次直接人类指令授权的是 Phase 05A 设计基线与原型工作，不等于批准任何视觉方向，也不等于授权生产 UI 改造、发布或推送。

## 必须核实的工程事实

- 当前仓库 `zianai/VibeHealth`，本交付包审计 HEAD 为 `51e3d35afd413d9fc8e2048f8820041d7bd6f66b`；若实际 HEAD 不同，以当前 Git 为准并记录差异。
- 当前有 `src/health/` 与 `src/context/`，但 README 说明尚未接入正常启动路径。
- 当前仓库没有 Phase 04 Companion Agent 实际源码/任务/文档；不得假设 `src/companion/` 存在。
- T-002、T-003、T-004、T-005 仍为 `awaiting-human-review`；不能将其当作已批准视觉基线。
- `project/state.yaml` 当前 active_task 为 T-008；按 AGENTS 的并行任务规则创建 T-009，不得覆盖/关闭 T-008 的记录。

## 本专项范围

1. 在 `docs/vibehealth/phase05/` 落地本交付包的设计规范、IA、tokens、组件/可访问性、资产盘点、未决决策、验收、baseline decision 和 Phase 05B 门禁。
2. 在 `design/vibehealth/phase05/prototype/` 落地静态、可交互 HTML/CSS/JS 原型。
3. 用真实本地浏览器/Chromium 对 Today、Plan、Evidence、Settings、Quick Panel、Desktop Companion 视图截图；记录命令、浏览器版本、视口、文件 hash。若环境无法渲染，标 NOT_RUN，不可伪造截图。
4. 在 `design/vibehealth/phase05/visual-evidence/` 保存实际截图和 manifest。
5. 创建 `work/active/T-009-desktop-experience/task.yaml` 与 `decisions.md`，使用 schema 3 / protocol 3.0；在 task 中明确 `awaiting-human-review` / candidate baseline，不得标为 approved。
6. 记录 `approved_baseline_subject: pending-human-approval`、`implementation_render_subject: not-created`、`conformance_status: awaiting-human-review`；用户确认前不得声明视觉通过。
7. 形成 Phase 05B 实施门禁与下一阶段 handoff。

## 严格禁止

- 不修改 `electron/`、`src/pet.*`、`src/panel.*`、`src/settings.*`、`src/sprite.js`、`src/poses/`、`src/health/`、`src/context/`、`src/scheduler.cjs`。
- 不修改 `package.json`、`package-lock.json`、README、现有 T-002 至 T-008 任务记录。
- 不改启动路径、不接真实引擎、不新增依赖、不引入 React/Vite/Tailwind。
- 不重绘、替换或重新授权用户提供的角色资产；原型可用鲸尾标记占位，并明确标记。
- 不擅自决定 PD-01/02/07/12/13/14，不修改旧用户设置语义。
- 不将电脑活动估计说成久坐/真实用眼；不显示健康总分、排名或连续打卡。
- 不声称 Phase 04 已实现、真实 OS 已验证、医学审核已完成或视觉基线已获批准。
- 不提交、不推送、不发布。

## 完成报告

报告真实文件清单、原型打开方法、渲染截图和 hash、已检查的现有代码范围、未决产品决策、Phase 04/真实 OS 阻塞、Phase 05B 进入条件。对视觉任务，实际截图是证据；HTML 源码本身不是视觉渲染证据。
