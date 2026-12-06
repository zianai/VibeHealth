---
task_ref: "work/active/T-012-desktop-experience/task.yaml"
approved_baseline_subject: "sha256:f611af097dbe6ae83b6b71d1b3b8d20203ab0476556604f0de4377207f16b7f0"
approved_baseline_ref: "docs/vibehealth/phase05/package/design/vibehealth/phase05/visual-evidence/manifest.json"
candidate_baseline_subject: "sha256:f611af097dbe6ae83b6b71d1b3b8d20203ab0476556604f0de4377207f16b7f0"
candidate_baseline_ref: "docs/vibehealth/phase05/package/design/vibehealth/phase05/visual-evidence/manifest.json"
implementation_render_subject: "sha256:b388e47fef57f267d7b65e7be8e7a9dda44cc443ef59c506658f06a06b60c2de"
implementation_render_ref: "design/vibehealth/phase05/implementation-evidence/implementation-manifest.json"
implementation_task_ref: "work/active/T-013-phase05b-production-ui/task.yaml"
baseline_decision_ref: "docs/vibehealth/phase05/BASELINE-DECISION.md"
conformance_status: "pending"
---

# Phase 05 视觉基线决策记录

本文件只记录 Quiet Atelier 视觉基线的人工批准：批准的是哪一份、依据什么、包含什么、不包含什么。实现和实现的截图归 T-013（`work/active/T-013-phase05b-production-ui/`）。它取代交付包里的同名文件（那份的 front matter 里同一个键重复了四遍，原样留在 `package/` 里）。

`conformance_status` 是 `pending`：基线已批准，实现截图也已产出，但一致性还没有人复核。它是协议里的取值；复核给出带 verdict 的独立记录之后才会改成结论。

## 人工批准事实

- 批准日期：2026-12-05。
- 批准者：产品负责人（本项目用户）。
- 依据：产品负责人在本会话的直接指令——「根据07-CODEX-PROMPT.md提示词帮我完成」，附交付包 `F:\VibeHealth-Phase05B-Production-UI.zip`（sha256 `1f4dff7dbc55700eeb96351647e3f2e0215a9f31d3821badb827c05764b91f65`）。该包的 `docs/07-CODEX-PROMPT.md` 第一段写明「产品负责人已于 2026-12-05 明确批准 Quiet Atelier 视觉基线」并绑定下面的精确 SHA-256，同时指示把批准记入本文件与 T-012 的决策记录。
- 旁证（不作为依据）：交付包的 `docs/01-BASELINE-APPROVAL.md` 记有产品负责人对「是否认可这版 Quiet Atelier 作为 VibeHealth Phase 05B 的视觉基线？」回复「我认可」。那是交付包对另一次对话的转述，本会话没有观察到原话；按 `AGENTS.md`，别的代理转述的「人同意了」不单独立据，立据的是上面这句当前指令。

## 精确批准对象

批准对象是下面这个文件的原始字节，其 SHA-256 为：

`f611af097dbe6ae83b6b71d1b3b8d20203ab0476556604f0de4377207f16b7f0`

本机引用：`docs/vibehealth/phase05/package/design/vibehealth/phase05/visual-evidence/manifest.json`。落地时核过：该文件的哈希与上值相符；清单所列七张截图与 Phase 05B 交付包 `approved-reference/` 里的同名文件逐字节相同。

该清单所列视图：

- Today
- Rhythm / Plan
- Evidence
- Settings
- Quick Panel
- Desktop Companion
- Overview（由上述六张截图派生）

渲染来源是 Phase 05A 的原型在无头 Chromium 里的渲染（1600×1000，设备缩放 1，装有 Noto Sans CJK SC 的环境），不是 Electron 生产应用截图。被批准的文件必须原样保留，不能为了改状态字段去动它；人工批准由本记录承载。

**两份渲染的关系。** T-012 落地时在本机重渲染过一次，得到 `sha256:4de22ee772a7c912a02f6c4eb4c6de120deea10286c364bc099eb6e86c0a8f46`（`design/vibehealth/phase05/visual-evidence/manifest.json`）。两份清单指向的原型是同一组字节——`design/vibehealth/phase05/prototype/` 的四个文件与交付包逐字节相同——差别只在截图的字体环境。被批准的是交付包那一份；本机重渲染只作对照，登记在 T-012 的 `x_local_rerender_subject`。重跑渲染工具会覆盖本机那一份，不影响批准对象。

## 批准范围

本次批准冻结以下视觉基线：

1. 方向名称：Quiet Atelier / 安静的工作室。
2. 品牌色彩：瓷白、围裙白、深蓝、少量金色点缀；核心角色色沿用仓库现有色值。
3. 字体职责：桌面 UI 使用清晰的系统无衬线字体；桌宠说话气泡继续使用现有霞鹜文楷子集，并遵守其许可与字符表限制。
4. 桌面信息架构：桌宠 + 独立 Quick Panel + 主窗口 Today / Plan / Evidence / Settings。
5. 组件层级、卡片、导航、状态标签、留白、圆角、阴影、低干扰动效与整体版式，以批准清单所指的原型和截图为视觉依据。
6. 保留现有蓝发鲸尾角色，不重绘、不替换、不借用其他 IP。

批准是原样的：原型实测到的缺陷（`PROTOTYPE-TEST-REPORT.md`：270 段文字里 179 段小于 13px、153 段对比度不到 AA、6 个开关没有可访问名称、样式表里没有焦点样式）不是设计选择，留到 Phase 05B 修（`OPEN-DECISIONS.md` 的 D01、D02）。所以实现截图会与批准的截图在字号、对比度和开关上不同。

## 不在本次批准范围内

- PD-01：安静 / 躲起来模式的新旧语义迁移。
- PD-02：旧 state.json 的迁移策略、备份与损坏恢复。
- PD-03：是否提供持久行为记录开关及范围；「默认不记账」继续有效。
- PD-04：计时结束后的确认交互力度。
- PD-07：新安装默认提醒开关与医学参数。
- PD-08：正式品牌名与口号。英文小标与口号按批准的原型落地，名字本身未定。
- PD-10、PD-12、PD-13、PD-16。
- PD-14：T-002、T-003、T-004、T-005 的独立现场验收或任务签收。
- 医学证据的独立审核，任何医学数字或规则的发布批准。
- Health / Context / Companion 的真实生产接线，摄像头、麦克风、云服务或 LLM。
- Windows / macOS 平台支持声明、签名、安装包与公开分发。
- 用户提供的角色立绘是否具备公开再分发授权。

## 实现与视觉一致性

- 实现归 T-013。Electron 实际运行截图清单 `design/vibehealth/phase05/implementation-evidence/implementation-manifest.json` 已于 2026-12-05 产出，SHA-256 是 `b388e47fef57f267d7b65e7be8e7a9dda44cc443ef59c506658f06a06b60c2de`，即 `implementation_render_subject`（本文件 front matter 与 T-013 的任务记录各记一份，以任务记录为准）。它取自本机真实系统缩放 150%；同目录下 `scale-100/`、`scale-125/` 是强制缩放的补充对照，只作参考。清单带取证时间戳，重新取证会得到新的哈希，那时这两个字段要跟着更新，之前的一致性结论也随之失效。
- 一致性结论必须同时绑定本文件的 `approved_baseline_subject` 和那个 `implementation_render_subject`，并有一份带 verdict 的独立复核记录（`review.md` 的 front matter 绑定这两个 subject）。源码结构、token 检查、Chromium 原型截图都不能替代。
- 实现相对批准原型的差异分两类，复核时逐项过：
  - **批准就带着的**：字号不小于 13px、文字对比度达到 AA、开关有名称和状态、有焦点样式、用了 tokens。这些是 `OPEN-DECISIONS.md` D02 的硬性验收门槛。
  - **数据契约要求的**：原型里的演示数据（会话时长、覆盖率、时间线、候选干预）换成真实设置或解释性空状态；设置页只放真实存在的开关；科学依据页只放来源元数据与审核状态。
  - **本阶段不做的**：桌宠气泡保持现状，没有向批准原型里更宽的气泡靠拢（Phase 05B 按指令不改桌宠）。
- 一份已知的不匹配，留给做一致性结论的人：协议的检查脚本只认清单里名为 `frames`、`screens`、`nodes`、`surfaces`、`pages` 的键，而被批准的这份清单用的是 `screenshots`。`conformance_status` 是 `pending` 时脚本不检查这一点；将来要下结论（`matched` 或 `differences_accepted`）时，脚本会对这份清单报「不是受支持的视觉清单形态」。到那时要么给脚本补一个可读的包装清单（内容不变、另存新文件，subject 仍指原文件），要么扩展脚本；不能为了通过检查去改被批准的文件。
- 被批准的 subject 一变，之前的一致性结论就失效。

## 候选的来历

- T-012（Phase 05A）落地交付包 `VibeHealth-Phase05-Desktop-Experience.zip`，在本机渲染出候选 `sha256:4de22ee7…`，当时标为等待批准，并列出候选相对现行基线 T-002～T-005 的 13 处实质变更（`VISUAL-DIFF-T002-T005.md`）。
- 之后产品负责人以 Phase 05B 交付包为载体下达批准与实施指令，批准对象绑定交付包自带的那份渲染（`sha256:f611af09…`）。13 处变更里落在主窗口与快速面板上的部分，随原型一起被接受；落在桌宠一侧的部分本阶段不实施，是否跟进仍未定。
- T-002～T-005 没有因为这次批准而被验收。
