# Codex 执行指令：VibeHealth Phase 05B

将本文件完整发送给 Codex，并附带整个 Phase 05B ZIP。

---

正式进入 **VibeHealth Phase 05B — Desktop Experience Production UI Implementation**。

产品负责人已于 2026-12-05 明确批准 Quiet Atelier 视觉基线。批准对象是 Phase 05A `visual-evidence/manifest.json` 的精确 SHA-256：

`f611af097dbe6ae83b6b71d1b3b8d20203ab0476556604f0de4377207f16b7f0`

这是本专项的正式设计基线，不再把它标记为待视觉批准。请使用交付包 `docs/01-BASELINE-APPROVAL.md` 记录的批准范围与限制。

## A. 启动前必须做的治理检查

1. 完整读取仓库 `AGENTS.md`、`project/state.yaml`、当前 active task、T-008 handoff、T-009 task/decisions、Phase 01 PRD/DECISIONS/BASELINE-AUDIT、Phase 02/03 规格与 handoff。
2. 重新检查 GitHub/本地 HEAD、当前分支、`git status --short --branch`、未提交修改、现有 worktree 与受保护路径。不要假设上次审计 HEAD 仍然是最新。
3. 检查项目记忆协议 schema 3 / protocol 3.0 的验证器与合法 task status；不要发明状态值。
4. 将本次人类批准记录到 `docs/vibehealth/phase05/BASELINE-DECISION.md` 和 `work/active/T-009-desktop-experience/decisions.md`，更新 T-009 的 visual_alignment：
   - `approved_baseline_subject = sha256:f611af097dbe6ae83b6b71d1b3b8d20203ab0476556604f0de4377207f16b7f0`
   - `candidate_baseline_subject` 保持同一 subject
   - `implementation_render_subject = not-created`
   - `conformance_status = approved_baseline_pending_implementation`
5. **不要修改原始 `visual-evidence/manifest.json`**，否则批准 subject 失效。
6. 建立新的 `work/active/T-010-phase05b-production-ui/` 任务和决策记录，并按仓库协议更新 `project/state.yaml` 的 recovery focus。T-008/T-009 与新任务可以并存；不要擅自删除或重写旧任务历史。
7. T-008/T-009 曾将 `electron/`、桌宠 UI 等列入保护路径。本次 2026-12-05 的直接人类批准明确授权 Phase 05B 生产 UI 实施。请在 T-010 决策记录中精确记录：仅对本任务明确列入 scope 的 UI 文件解除本次冲突；`src/health/`、`src/context/`、`src/scheduler.cjs`、角色素材、字体、`electron/figure.cjs`、`electron/icon.cjs` 等仍受保护。若仓库协议验证器不允许此类有界覆盖，或发现未解决的真实冲突，先停在治理报告，不要绕过。
8. 若工作区存在 dirty 或来源不明改动，先保护并报告；不得 reset、clean、stash、覆盖或自动切换分支。不要提交、推送、创建 PR 或发布。

## B. 本专项授权范围

授权实现：

1. 新增 Electron 主窗口，提供 Today / Plan / Evidence / Settings 四个页面。
2. 主窗口与托盘、Quick Panel、旧设置入口的导航连接。
3. Quick Panel 按批准视觉基线调整，但保留 260×334 独立窗口与人物轮廓定位。
4. 主窗口使用独立最小权限 preload；新增 IPC 必须校验 sender、route、action 与 setting keys。
5. 通过现有 `src/scheduler.cjs` 读取/更新当前真实提醒设置与状态。
6. Evidence 页面只读展示 `src/health/data/evidence.json` 的安全元数据，明确临床审核 pending，不展示未审核数值。
7. 新增纯逻辑 view-model / adapters / tests / Electron selftest / 实际渲染截图与 manifest。
8. 更新 Phase 05 设计、实现报告、验收矩阵与 T-010 handoff。

## C. 严格禁止

- 不修改 `src/health/`、`src/context/`、`src/scheduler.cjs` 的领域逻辑、医学规则或状态机。
- 不把 Health / Context 接入正常启动路径，不展示真实 Health candidate。
- Phase 03 G35 仍 BLOCKED，不运行 `scripts/context-probe.cjs --opt-in`，不声明真实 OS 感知已支持。
- Phase 04 Companion Agent 尚未有真实代码时，不接真实 Agent、不展示假 AI 对话、不调用任何模型 API。
- 不把键鼠信号说成久坐或实际用眼；actual sitting/gaze/drink/sleep 保持 null/unknown。
- 不改任何旧提醒默认值、旧 state.json schema、quiet/hidden 语义或用户已保存设置。
- 不新增行为历史、SQLite、localStorage、云同步、账号、摄像头、麦克风或屏幕截图采集。
- 不重绘/替换角色，不改 `src/pet.js`、`src/pet.html`、`src/pet.css`、`src/sprite.js`、`src/poses/`、`src/fonts/`。
- 不改 `electron/figure.cjs` 或 `electron/icon.cjs`。
- 不安装、升级或移除依赖；不修改 `package-lock.json`。`package.json` 仅允许必要的测试 script 变更。
- 不 commit、push、PR、Release 或生产发布。

## D. 推荐实现结构

- `src/app.html` / `src/app.css` / `src/app.js`：主窗口 UI。
- `electron/app-preload.cjs`：主窗口专用最小 API。
- `src/app/`：纯 view-model、route allowlist、evidence metadata adapter、legacy scheduler adapter。
- `src/panel.html/css/js`：Quick Panel 视觉与“打开工作台”入口。
- `electron/main.cjs`：新增 main window 生命周期、托盘入口、Quick Panel 导航及严格 IPC 校验。
- `test/app/`：纯逻辑与 IPC contract 测试。

保留旧 `src/settings.html/js/css` 作为 fallback；生产 `settings:open` 可以导航到主窗口 Settings，但必须保留回退路径。

## E. 数据契约要求

- Today / Plan 的真实数据只能来自 legacy scheduler 的实际 settings/runtime。
- legacy timer 必须标注为“桌宠提醒计时/你的提醒设置”，不得叫作真实健康测量。
- Context UI 显示“尚未接入生产路径 / 当前无法可靠判断”；不能显示原型中的演示时长。
- Health UI 只显示来源元数据与临床审核 pending；不显示 `supports_claim` 或 `study_details` 数字。
- Companion / AI 功能未实现则隐藏或明确不可用，不能模拟。
- 默认不持久化行为历史；跳过/推迟/关闭不记录。

## F. 兼容与体验要求

- 桌宠 300×360、透明、置顶、像素命中、透明区穿透和拖动必须保持。
- Quick Panel 继续按人物可见轮廓定位，不得遮挡人物或气泡。
- 关闭主窗口只隐藏，后台桌宠继续运行；退出仍通过托盘。
- 主窗口打开/关闭不得改变计时。
- 保持现有 Windows 优先工程基线；macOS 不得宣称已支持，除非单独实测。
- 键盘导航、focus-visible、ARIA 状态、WCAG 2.2 AA 对比目标、reduced motion 必须实现。
- 不引入远程资源或 CDN；主窗口 CSP 与 DOM 安全必须落实。

## G. 测试与证据

1. `npm test`：旧 legacy + Health + Context + 新 app 测试全部通过。
2. `npm run selftest`：扩展验证主窗口、导航、设置映射、Quick Panel 入口与原有桌宠回归；若 Electron 二进制缺失，标记 BLOCKED/NOT_RUN，不伪造通过。
3. 生成 Electron 实际运行截图（至少 Today、Plan、Evidence、Settings、Quick Panel、Desktop Companion）和 `implementation-manifest.json`，记录 OS、Electron 版本、viewport、DPI、截图路径、bytes 与 SHA-256。
4. 将实现截图 subject 记录到 `BASELINE-DECISION.md`，但 conformance 在独立视觉审查前保持 `awaiting-human-review`。
5. 逐条更新 `UI01–UI42` 与 `G51–G58`；未实测标 BLOCKED / NOT_RUN，不把设计存在写成实现通过。

## H. 完成报告

输出：实际改动文件、未改的保护路径、主窗口/Quick Panel 行为、设置兼容结果、所有测试原始结果、真实截图 manifest/hash、平台限制、尚未接入的引擎、未决产品决定、回滚方法、T-010 handoff。

最后明确：本专项不提交、不推送、不发布。等待产品负责人审阅实际 Electron 截图及视觉一致性后，再决定后续集成。
