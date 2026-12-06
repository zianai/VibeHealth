---
task_ref: "work/active/T-009-desktop-experience/task.yaml"
subject: "sha256:f611af097dbe6ae83b6b71d1b3b8d20203ab0476556604f0de4377207f16b7f0"
subject_ref: "design/vibehealth/phase05/visual-evidence/manifest.json"
approved_baseline_subject: "sha256:f611af097dbe6ae83b6b71d1b3b8d20203ab0476556604f0de4377207f16b7f0"
candidate_baseline_subject: "sha256:f611af097dbe6ae83b6b71d1b3b8d20203ab0476556604f0de4377207f16b7f0"
implementation_render_subject: "not-created"
baseline_decision_ref: "docs/vibehealth/phase05/BASELINE-DECISION.md"
conformance_status: "approved_baseline_pending_implementation"
---

# Phase 05 Quiet Atelier 视觉基线批准记录

## 1. 人工批准事实

- 批准日期：2026-12-05（Asia/Shanghai）。
- 批准者：产品负责人（本项目用户）。
- 直接指令：用户在收到“是否认可这版 Quiet Atelier 作为 VibeHealth Phase 05B 的视觉基线？”后明确回复：**“我认可”**。
- 批准性质：对 Phase 05A 已渲染候选视觉基线的明确人工批准，不是仅仅表示喜欢方向。

## 2. 精确批准对象

批准对象是 `design/vibehealth/phase05/visual-evidence/manifest.json` 的原始字节，其 SHA-256 为：

`f611af097dbe6ae83b6b71d1b3b8d20203ab0476556604f0de4377207f16b7f0`

该 manifest 所列视图：

- Today
- Rhythm / Plan
- Evidence
- Settings
- Quick Panel
- Desktop Companion
- Overview（由上述六张截图派生）

渲染来源是 Phase 05A 的本地 Chromium headless 原型，不是 Electron 生产应用截图。manifest 必须原样保留，不能为了把状态字段改成 approved 而修改它；人工批准由本决策记录承载。

## 3. 批准范围

本次批准冻结以下视觉基线：

1. 方向名称：**Quiet Atelier / 安静的工作室**。
2. 品牌色彩：瓷白、围裙白、深蓝、少量金色点缀；核心角色色沿用仓库现有色值。
3. 字体职责：桌面 UI 使用清晰的系统无衬线字体；桌宠说话气泡继续使用现有霞鹜文楷子集，并遵守其许可与字符表限制。
4. 桌面信息架构候选：桌宠 + 独立 Quick Panel + 主窗口 Today / Plan / Evidence / Settings。
5. 组件层级、卡片、导航、状态标签、留白、圆角、阴影、低干扰动效与整体版式，以批准 manifest 所指向的原型和截图为视觉依据。
6. 保留现有蓝发鲸尾角色，不重绘、不替换、不借用其他 IP。

## 4. 不在本次批准范围内

本次视觉批准**不等于**以下决定已批准：

- PD-01：安静/隐藏模式的新旧语义迁移。
- PD-02：旧 state.json 的实际迁移策略、备份与损坏恢复策略。
- PD-03：是否提供持久行为历史开关及历史数据范围；现有“默认不记账”基线继续有效。
- PD-04：计时结束后的确认交互力度。
- PD-07：新安装默认提醒开关与医学参数。
- PD-12：历史保留期、导出格式与清空范围。
- PD-13：首次启动及老用户升级引导。
- PD-16：睡眠计划双入口。
- 医学证据的独立审核、任何医学数字或规则的发布批准。
- Health / Context / Companion 的真实生产接线、摄像头/麦克风、云服务或 LLM。
- Windows/macOS 平台支持声明、签名、安装包与公开分发。
- 用户提供的角色立绘是否具备公开再分发授权。
- T-002、T-003、T-004、T-005 的独立现场验收或任务签收。

## 5. 实施与视觉一致性

- Phase 05B 实施后必须生成 Electron 实际运行截图与新的 implementation manifest。
- `implementation_render_subject` 必须绑定真实截图 manifest 的不可变 SHA-256。
- 视觉一致性审查必须同时绑定本次 `approved_baseline_subject` 与实际 `implementation_render_subject`。
- 源码结构检查、CSS token 检查或 Chromium 原型截图不能替代 Electron 实际渲染证据。
- 生产实现若要改变批准基线中的布局、配色、字体职责或角色呈现，必须先更新候选、重新渲染并取得新的人工批准。
