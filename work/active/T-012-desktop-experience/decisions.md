# T-012 决策记录

只记下游工作依赖、且代码与 Git 解释不了的选择。条目格式照项目记忆协议。

## Phase 05A 的启动授权与范围

- Question: 是否启动 Phase 05 的桌面体验与品牌视觉工作，授权到哪里为止。
- Decision: 启动 Phase 05A：落地 Quiet Atelier 设计候选基线、六个交互视图的原型、首次启动 / 老用户升级 / 隐私授权 / 设置迁移的交互规范、真实渲染证据与 Phase 05B 实施门禁。不授权：批准视觉方向、修改生产 UI、接入真实引擎、改启动路径、提交 / 推送 / 发布。
- Subject or revision: 交付包 `VibeHealth-Phase05-Desktop-Experience.zip`（27 个文件，sha256 `d0864cf5f9f83ee7bf10576857bef86819a7cb810a06565cf553bbe424d8dae5`）；基线 HEAD `51e3d35`（`main`），工作树带着未提交的 Phase 04 与收尾改动。
- Scope and conditions: 人的指令与交付包自带的执行提示词有两处不同，以人的指令为准：视图名用 Rhythm（交付包文档里 Plan 与 Rhythm 混用）；交付包没有要求的「形成完整的首次启动、升级、隐私授权与设置迁移交互规范」是人的指令加进来的。
- Not decided: Quiet Atelier 是否成为最终视觉方向；主窗口与设置整合；T-002～T-005 的遗留验收；PD-01/02/03/04/07/12/13/14/16。
- Authority or source: direct human instruction，2026-12-05，「正式进入 VibeHealth Phase 05A — Desktop Experience 视觉基线与交互原型专项」。

## 任务编号用 T-012，不用交付包里的 T-009

- Question: 交付包要求创建 `work/active/T-009-desktop-experience`，而本地已经有 `T-009-intervention-scheduler`。
- Decision: 新记录用 `T-012-desktop-experience`。交付包自己的记录原样留在 `docs/vibehealth/phase05/package/work/active/T-009-desktop-experience/` 里，只作上下文。
- Subject or revision: `work/active/T-012-desktop-experience/task.yaml`；`project/state.yaml` 的 `active_task`。
- Scope and conditions: 交付包是对着公开仓库写的——那时 `active_task` 还是 T-008，下一个空号是 T-009。本地此后多了 T-009（已退役的首个增量）、T-010（Companion Agent）、T-011（Phase 04 收尾）。同一个号码指向两个任务会让「T-009」这种简称失去指代；记录之间靠完整 ID 引用，所以改名不丢任何东西。人的指令里写的「建立 T-009 设计任务记录」出自交付包的提示词，意图是「建这个设计任务的记录」，不是要与本地的 T-009 合并。
- Not decided: 无。产品负责人如果坚持沿用 T-009-desktop-experience 这个目录名，改一个目录名和几处引用即可。
- Authority or source: 执行者的解读，依据 AGENTS.md「一条事实只有一个可写的家」与交付包自己的话「若执行时 HEAD / 文件状态变化，以当前 Git 与项目记忆为准并记录差异」。

## 交付包里过时或不实的陈述，以当前仓库为准

- Question: 交付包写「当前仓库没有 Phase 04 Companion Agent」「Electron 37.10.3」「active_task 为 T-008」，与本机不符。
- Decision: 落地的文档按本机实际改写，并在落地核对记录里逐条留痕。交付包的原样副本不改一个字。实际状态如实写：`src/companion/` 已在本地工作树实现（未提交、未被人签收、没有接入启动路径）；`package.json` 在工作树里是 Electron 45.6.1（未提交，公开仓库仍是 37.10.3）；`active_task` 是 T-011；Phase 03 在 Windows 上有了一段空闲档位的实机采样，G35 仍未通过。
- Subject or revision: `docs/vibehealth/phase05/LANDING-NOTES.md` 的事实更正表。
- Scope and conditions: 人的指令明确写「不假设 Phase 04 Companion Agent 已经完成」。本任务既不把它说成不存在，也不把它说成已完成。
- Not decided: 无。
- Authority or source: AGENTS.md 的权威顺序：代码与 Git 高于交接与审查声明。

## 交付包的截图和测试报告只是声明

- Question: 交付包自带七张「实际 Chromium 渲染」截图、manifest 和一份写着 PASS 的原型测试报告，能不能直接当作本任务的视觉证据。
- Decision: 不能。本任务自己用真实 Chromium 渲染一遍、自己实测一遍，证据用自己的 manifest；交付包的截图保留在原样副本里，并与本任务的渲染逐张对照后记录异同。交付包内部的哈希是自洽的（七个文件与 manifest 一致，`f611af09…` 就是它 manifest 自身的哈希），这只能说明文件没被改过，不能说明渲染是真实的。
- Subject or revision: `design/vibehealth/phase05/visual-evidence/`；`docs/vibehealth/phase05/VISUAL-RENDER-RECORD.md`、`PROTOTYPE-TEST-REPORT.md`。
- Scope and conditions: AGENTS.md：交接与审查声明的权威最低；「HTML 本身不是运行时渲染」。
- Not decided: 无。
- Authority or source: 同上。

## 原型原样落地，发现的矛盾列为未决，不替人改设计

- Question: 读原型时发现它与自己的规范矛盾——tokens 写正文最小 13px，CSS 里大量 8–12px；规范说气泡保留霞鹜文楷，原型气泡用的是系统无衬线；CSS 是硬编码的几十个一次性色值，没有真正用上 tokens；开关没有可访问名称，也没有焦点样式。要不要在落地时改掉。
- Decision: 不改。原型按交付包的字节原样落地并渲染，作为「候选 A」。所有矛盾写进原型测试报告与未决决策，并给出处理建议。要不要出一版修正后的候选，由产品负责人看过之后定。
- Subject or revision: `design/vibehealth/phase05/prototype/`（与交付包逐字节一致）；`docs/vibehealth/phase05/OPEN-DECISIONS.md`。
- Scope and conditions: 人的指令：「必须先确认视觉候选与原有 T-002 至 T-005 的差异，保留所有尚未获得人工确认的决策。」字号、字体与控件样式都是尚未获确认的设计决定；执行者替人改掉，等于把一个未获确认的方向换成另一个。
- Not decided: 全部保留为未决。
- Authority or source: direct human instruction（同上）。

## 渲染器与视口

- Question: 用什么做「真实浏览器渲染」。
- Decision: 用仓库已安装的 Electron 45.6.1 自带的 Chromium，以 `file://` 直接加载原型，视口 1600×1000、设备缩放 1。渲染与实测脚本放在 `design/vibehealth/phase05/tools/`，用临时 userData，不碰应用数据，不新增依赖。
- Subject or revision: `design/vibehealth/phase05/tools/render-evidence.cjs`；`VISUAL-RENDER-RECORD.md`。
- Scope and conditions: 交付包的截图是「Chromium headless via Playwright page.set_content」，同视口。视口与缩放保持一致是为了能逐张对照；加载方式不同（`file://` 对注入内容），差异如实记录。本机缩放是 150%，所以明确用设备缩放 1，渲染结果不代表高 DPI 下的样子。
- Not decided: 高 DPI、多屏与真实 Electron 窗口里的样子要等 Phase 05B 实测。
- Authority or source: 人的指令「保存真实浏览器渲染截图」；交付包提示词「无法渲染则标 NOT_RUN，不可伪造截图」。执行者选了不新增依赖的做法。

## 任务记录按协议用顶层平铺键，视觉对齐记为 reserved

- Question: 交付包自带的 `task.yaml` 把视觉对齐的字段写成一个嵌套的 `visual_alignment:` 块，`conformance_status` 取 `awaiting-human-review`；T-012 起初照这个格式写。项目记忆协议自带的检查脚本 `check_project_memory.py` 报「unsupported nested YAML」。
- Decision: 改用顶层平铺键。`visual_alignment: reserved`——产品负责人保留了视觉决定，这正是本任务的状态；`conformance_status: not_required`——既没有被批准的基线，也没有实现渲染，无从比对；`approved_baseline_subject` 与 `implementation_render_subject` 写明「没有批准」「没有创建」；候选的 subject 与它的本机引用单列为 `candidate_baseline_subject` 与 `candidate_baseline_ref`；尚未答复的产品选择列在 `unresolved_choices` 里。
- Subject or revision: `work/active/T-012-desktop-experience/task.yaml`。
- Scope and conditions: `reserved` 加上未清空的 `unresolved_choices` 的效果是：只要产品负责人没有把 `visual_alignment_status` 置为 `accepted` 或 `delegated`、没有答复那些选择，任何从这个记录出发的「已开始实施」或「已完成」声明都会被检查脚本挡下。这是有意的：它把「等待批准精确视觉基线后才进入 Phase 05B」落成了机器可查的约束，而不只是文档里的一句话。
- Not decided: 视觉方向本身、全部设计决定与产品决定（见 `docs/vibehealth/phase05/OPEN-DECISIONS.md`）。
- Authority or source: AGENTS.md「Validate schema 3 / protocol 3.0 records」；`managing-vibe-project-memory` 的 `check_project_memory.py` 与 `references/visual-alignment.md`。

## 交接记录绑定 Phase 05A 全部产物的工作树摘要

- Question: `handoff_current: true` 应该指向什么。起初指向 `IMPLEMENTATION-GATES.md`，但协议要求被标为「当前」的交接记录自带 front matter：`task_ref` 指回本任务，`subject` 是一个能核对的身份。（T-010、T-011 的交接指向 `docs/vibehealth/phase04/PHASE05-HANDOFF.md`，那份文件没有 front matter；它们在本任务的受保护路径里，这里只记录，没有改。）
- Decision: 新写 `docs/vibehealth/phase05/PHASE05B-HANDOFF.md`。front matter 里 `task_ref` 指回 T-012，`subject` 是 `worktree:<摘要>`，`subject_paths` 逐个列出 54 个文件：`design/vibehealth/phase05/` 下的原型、工具与渲染证据（14 个），`docs/vibehealth/phase05/` 下的 16 份工作文档，`docs/vibehealth/phase05/package/` 下的 23 个归档副本，以及本决策记录。协议要求 `subject_paths` 的每一项都是普通文件，所以不能写目录。不含交接文件自身（否则摘要依赖包含它的文件），也不含 `task.yaml`：任务记录在恢复流程里先于交接被读到，改它的注记不应该让交接过期。
- Subject or revision: `docs/vibehealth/phase05/PHASE05B-HANDOFF.md`。
- Scope and conditions: 摘要用检查脚本自己的 `v3_worktree_digest` 计算，所以记录和检查总是同一个算法。这 54 个文件里任何一个被改动，这份交接就算过期：要先弄清改了什么、更新交接正文、重算摘要，之后才能继续说它「当前」。后来新增的文件不在清单里，要手动加进去再重算。候选基线的身份另有一层：`design/vibehealth/phase05/visual-evidence/manifest.json` 的 sha256 是 `4de22ee7…`，重跑渲染工具就会变。
- Not decided: 无。
- Authority or source: AGENTS.md「Handoff owns outgoing progress claims」「Optional current handoff records name a project-local task ref and exact subject in YAML front matter」；`check_project_memory.py` 对 current handoff 的校验。

## Quiet Atelier 的精确视觉基线获批，批准对象是交付包那份渲染

- Question: 候选基线有没有被产品负责人批准；批准的是哪一份渲染——本机重渲染的 `sha256:4de22ee7…`，还是 Phase 05A 交付包自带的 `sha256:f611af09…`。
- Decision: 已批准，对象是 `sha256:f611af097dbe6ae83b6b71d1b3b8d20203ab0476556604f0de4377207f16b7f0`，即交付包那份 `manifest.json` 的哈希。本机引用是 `docs/vibehealth/phase05/package/design/vibehealth/phase05/visual-evidence/manifest.json`。它冻结的是 Quiet Atelier 的方向、品牌色的职责、字体职责（桌面 UI 用系统无衬线，桌宠气泡继续用霞鹜文楷子集）、桌宠 + 独立快速面板 + 主窗口 Today / Plan / Evidence / Settings 的信息架构，以及批准清单所指原型与截图的版式和整体视觉语言。批准不含：PD-01/02/03/04/07/12/13/16、医学证据的独立审核、三个引擎的真实接线、平台支持与分发、T-002～T-005 的验收。
- Subject or revision: `sha256:f611af097dbe6ae83b6b71d1b3b8d20203ab0476556604f0de4377207f16b7f0`；交付包 `VibeHealth-Phase05B-Production-UI.zip`（sha256 `1f4dff7dbc55700eeb96351647e3f2e0215a9f31d3821badb827c05764b91f65`，46 个条目，原样副本在 `docs/vibehealth/phase05/phase05b-package/`）。
- Scope and conditions: 两份 manifest 指向的原型是同一组字节（`design/vibehealth/phase05/prototype/` 四个文件与交付包逐字节相同），差别只在截图的字体环境——交付包在装有 Noto Sans CJK SC 的环境里渲染，本机没有装。所以批准的是「交付包那套截图下的原型」。实施时以原型源码和交付包截图为视觉依据；本机重渲染只作对照。批准是原样的（`BASELINE-DECISION.md` 列的第一种方式）：原型实测到的缺陷（66% 的文字小于 13px、57% 的文字对比度不到 AA、开关没有名称、没有焦点样式）不是设计选择，Phase 05B 必须修，所以实现截图会与批准的截图在字号、对比度、开关上不同，要在一致性复核里逐项说明。被批准的文件一个字节都不能改；重跑渲染工具会覆盖的是本机那份 `visual-evidence/`，不影响批准对象，但会让 `x_local_rerender_subject` 失效。
- Not decided: PD-14（T-002～T-005 的验收）；PD-01/02/03/04/07/10/12/13/16；PD-08（英文小标与口号照批准的原型落地，正式名字未定）；D21（气泡动作的键盘路径）；D22 的剩余部分（真实多屏与 200% 缩放）；批准原型里桌宠一侧的改动要不要跟进（Phase 05B 按指令没有碰桌宠）。
- Authority or source: direct human instruction，2026-12-05，本会话：「根据07-CODEX-PROMPT.md提示词帮我完成」，附上述交付包。该提示词第一段即绑定这个 subject，并指示把批准记入本文件与 `BASELINE-DECISION.md`。交付包的 `docs/01-BASELINE-APPROVAL.md` 另记有产品负责人对「是否认可这版 Quiet Atelier 作为 VibeHealth Phase 05B 的视觉基线？」回复「我认可」——那是交付包对另一次对话的转述，本会话没有观察到原话，按 AGENTS.md 不以它立据；立据的是上面这句当前指令。
