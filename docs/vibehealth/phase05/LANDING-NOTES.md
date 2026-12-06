# Phase 05A — 交付包落地说明

本文件记录交付包从哪来、原样落在哪里、哪些说法与仓库现状不符。T-012 的决策记录在 `work/active/T-012-desktop-experience/decisions.md`。

## 1. 来源

| 项 | 值 |
|---|---|
| 文件 | `F:\VibeHealth-Phase05-Desktop-Experience.zip` |
| SHA-256 | `d0864cf5f9f83ee7bf10576857bef86819a7cb810a06565cf553bbe424d8dae5` |
| 文件数 | 27（1 个 README、4 个原型文件、8 个视觉证据文件、12 个文档、2 个任务记录文件） |
| 包内换行 | 全部是 LF，没有 CR |
| 落地时的 HEAD | `51e3d35afd413d9fc8e2048f8820041d7bd6f66b`（`main`，工作区带着未提交的 Phase 04 与收尾改动） |

压缩包是不可信的输入：解压在仓库里一个单独的、被 Git 忽略的目录（`.baseline/phase05a-2026-12-05/package-extract/`，只在本机），没有在里面运行任何解释器。落地前的工作区状态（`git status`、已跟踪文件的差异、未跟踪文件的打包）也存到了同一个目录，用于终验时核对「受保护路径没有被碰」。

## 2. 落在哪里

27 个文件全部逐字节一致（SHA-256 逐个核对）。包的目录结构本来就把原型放在 `design/vibehealth/phase05/prototype/`，所以按包内路径落地：

| 包内路径 | 落地位置 | 处理 |
|---|---|---|
| `design/vibehealth/phase05/prototype/{index.html, styles.css, app.js, assets/whale-tail.svg}` | 同名路径 | 原样，直接作为被渲染和被测试的原型 |
| `design/vibehealth/phase05/visual-evidence/*`（7 张图 + `manifest.json`） | `docs/vibehealth/phase05/package/design/vibehealth/phase05/visual-evidence/` | 原样副本，**不作为证据使用** |
| `docs/vibehealth/phase05/*.md`、`DESIGN-TOKENS.json`（12 个） | `docs/vibehealth/phase05/package/docs/vibehealth/phase05/` | 原样副本，不再修改 |
| `work/active/T-009-desktop-experience/{task.yaml, decisions.md}` | `docs/vibehealth/phase05/package/work/active/T-009-desktop-experience/` | 原样副本，不是本仓库的任务记录 |
| `README.md` | `docs/vibehealth/phase05/package/README.md` | 原样副本 |

四个原型源文件没有在 `package/` 下再放一份：原型有两份就得同步，而且 `package/` 是「不再修改」的归档。

写入方式：图片和 Markdown 用复制；HTML、CSS、JS、SVG、JSON、YAML 逐个用编辑工具写入，再逐个核对哈希。

27 个文件的哈希：

| 文件 | 字节 | SHA-256 |
|---|---:|---|
| `README.md` | 2037 | `bd3cb04c3a3078b9b95309a41a8f0111ab5644ad1928548cff4addcd523391b9` |
| `prototype/app.js` | 1053 | `b53da064e4aabc88262bd65f61b2e551816e905a897c01ca6ea3eab8732b3aef` |
| `prototype/assets/whale-tail.svg` | 367 | `a109fc9ca2a42a5ef27c20713ba61e6ead560a0da9d8ec1aefc507e198585f08` |
| `prototype/index.html` | 15937 | `d03ce1cf94dffb897eda4ef6f9dd5d1017edd77f80aefccee8fcc21a50c4dd8c` |
| `prototype/styles.css` | 19005 | `f30b85323f9b2fce80e252c333a88ad7350f9425497ce7ac3f3c7845c51cd0b2` |
| `visual-evidence/desktop.png` | 367316 | `70f26529bdb6882f22a6c32b3d2cd3a64df9d08636767eb5d862b91ed824e8f3` |
| `visual-evidence/evidence.png` | 182191 | `814019e0866766fd373b47ffcb9e011b176b8c8877bcc0e362f1e48368f5d55a` |
| `visual-evidence/manifest.json` | 2114 | `f611af097dbe6ae83b6b71d1b3b8d20203ab0476556604f0de4377207f16b7f0` |
| `visual-evidence/overview.png` | 422050 | `0f7656112c8685c8cd03c1e96aa1fae5bbaf4547ce6e2054acdc3d9bff057049` |
| `visual-evidence/quick.png` | 368705 | `1e1ea6e008387a9ef62ec905373fc73a9d00eaefb243f9425eb1ff77308fea9e` |
| `visual-evidence/rhythm.png` | 181259 | `21e170125548bf5967c0df60547ad4d297145f2d9d606bbb79b5633d3bca6ae1` |
| `visual-evidence/settings.png` | 144227 | `9dd102c86323c342a6e4344137d79f53897d98d0332fc4325ef6590c6ae911c6` |
| `visual-evidence/today.png` | 288002 | `20a580eb6e5358a5f2ce2d695034b17fb9d5a6a3d5a3879c47a3119aaf7deec5` |
| `docs/…/ACCEPTANCE.md` | 2961 | `2bde49e2daf4841182bfa2945293acf656e3ae4d8d55dd2624f4674e9418fc81` |
| `docs/…/ASSET-INVENTORY.md` | 2119 | `0ae8d50fd96ae5a53a14999ba7fae5ce966231a5e0f0c8f4a4a34861458bba25` |
| `docs/…/BASELINE-DECISION.md` | 2330 | `e2a212f2a5c7022126fb3f43cceb38e3aa6573e0ac249b5fea0902a79fa9399f` |
| `docs/…/CODEX-PROMPT.md` | 3482 | `14b37ffc8f8d63563122381b32b844c3b0273d023c9efe4b9e9275eef8cabdfc` |
| `docs/…/COMPONENTS-AND-ACCESSIBILITY.md` | 3079 | `66a569c6ae2a0f4a90bc97cf7306fe4df1d7235a7b6ad34b8187e59d69ed762e` |
| `docs/…/DESIGN-SPEC.md` | 9111 | `01c9c602f69e8438c7fb5411efe52bdf24d44bc3fa8b69c8c4a6d19162d85bb7` |
| `docs/…/DESIGN-TOKENS.json` | 3361 | `4a8de07f100269238993a96356454217bdfaf74e83e51115e3a50427a921008b` |
| `docs/…/IA-AND-FLOWS.md` | 3984 | `eca6bacba0099bb54e22899aa7c82528be0ae7ccc854a423134ebde34198e8c9` |
| `docs/…/IMPLEMENTATION-GATES.md` | 1554 | `7a40c51764b8a77333dbd2de742b492ec5ef5f11ae89d639ccfb3ce079a5e53a` |
| `docs/…/OPEN-DECISIONS.md` | 2495 | `6a2598ec361f9ec0b39fd944daef03f4cc8dd9e416d619b4c20619f13704208a` |
| `docs/…/PROTOTYPE-TEST-REPORT.md` | 742 | `933b6d5b0265b52187a7e44e7bd97c3c84df6961add6e9242a446423eca20607` |
| `docs/…/VISUAL-RENDER-RECORD.md` | 1653 | `d206706f98b4b7510aaae8f0615a3ceff74db9e0b0edd9148e94a4690fa085de` |
| `work/…/T-009-desktop-experience/decisions.md` | 2014 | `265e75476db1858810be7c23e7c441dea1b2c2572ce23a5af53e375a6640662e` |
| `work/…/T-009-desktop-experience/task.yaml` | 3993 | `580f2460d242a6b6af0ec733d3cd2a850b649aafba0a7dbe8029fa246b9ec451` |

（`docs/…/` 是 `docs/vibehealth/phase05/`，`work/…/` 是 `work/active/`。）

## 3. 包自身的问题

副本原样保留，这些问题只在这里登记，不改副本。

- **`BASELINE-DECISION.md` 里同一个键重复了四遍**（front matter 的 `candidate_baseline_subject` 四行、正文的「Candidate manifest SHA-256」四条）。看起来是模板变量被重复展开。按 YAML 的常规读法，重复键是无效的。
- **导航名不一致。** README、`DESIGN-SPEC.md`、`IA-AND-FLOWS.md`、`ACCEPTANCE.md`、`CODEX-PROMPT.md` 都把第二页叫「Plan（节奏）」，原型的参数却是 `?view=rhythm`，截图标签是 RHYTHM。
- **任务编号撞号。** 包里的提示词要求「创建 T-009」，但本仓库的 `T-009-intervention-scheduler` 已经被 Phase 04 的首个增量占用（已退役，记录保留）。本仓库这次用 **T-012**（T-010、T-011 也已占用）。
- **包里的 `candidate_baseline_subject` 是 `sha256:f611af09…`**，即包自带 `manifest.json` 的哈希。那是交付包作者环境里的渲染；本机重渲染之后 manifest 的哈希是 `sha256:4de22ee7…`。两者不是同一个 subject。
- **包里的截图没有记录渲染用的字体。** 逐像素对照表明它和没装 Noto Sans CJK SC 的 Windows 上的渲染不一样（`VISUAL-RENDER-RECORD.md` §4）。
- 包里的 `PROTOTYPE-TEST-REPORT.md` 只有 742 字节，只覆盖交互冒烟。
- **任务记录的格式不合协议。** 包里的 `task.yaml` 把视觉对齐的字段写成一个嵌套的 `visual_alignment:` 块，`conformance_status` 的值是 `awaiting-human-review`。项目记忆协议（schema 3 / protocol 3.0）不接受嵌套 YAML；这个字段的取值也只有 `not_required`、`pending`、`matched`、`changes_requested`、`differences_accepted` 五种。本仓库的 T-012 记录改用顶层平铺键：`visual_alignment: reserved`（产品负责人保留了视觉决定）、`conformance_status: not_required`（没有已批准的基线，也没有实现渲染，无从比对），并通过协议自带的检查脚本 `check_project_memory.py`。

## 4. 包里过时或不实的陈述，以仓库为准

| 包里的说法 | 仓库的实际情况 |
|---|---|
| 「Electron 37.10.3」 | 45.6.1（T-011 收尾时升级，`package.json` 的改动还没有提交） |
| 「当前公开仓库没有 `src/companion/`、`docs/vibehealth/phase04/` 或 Phase 04 实际任务记录」 | 对**公开 HEAD** `51e3d35` 来说属实。本地工作区已经有 `src/companion/`、`docs/vibehealth/phase04/` 和 T-010 的记录，但都没有提交，也都在等人审 |
| 「`project/state.yaml` 当前 `active_task` 为 `T-008-context-engine`」 | Phase 05A 启动前是 `T-011-phase04-closeout`；现在是 `T-012-desktop-experience` |
| 「Health / Context 尚未接入正常启动路径」 | 属实：`electron/main.cjs` 仍然只 `require` 旧的 `src/scheduler.cjs` |
| 「真实 OS 实测仍有阻塞」「G35 BLOCKED」 | 仍然没有通过。Windows 上在 T-011 跑过一次隔离探测，只观测到空闲态，锁屏与休眠没有证据 |
| 「Phase 04 Companion Agent 未实现」 | 公开 HEAD 属实。本地工作区里有 Phase 04 的实际代码（`src/companion/`，待人审、未接入），接口已经可以对照，见 `ENGINEERING-ALIGNMENT.md` |
| 提示词里的视图名「Today, Plan, Evidence, Settings, Quick Panel, Desktop Companion」 | 人类指令写的是 **Rhythm**；以指令为准，原型的参数名也正好是 `rhythm` |
| 提示词里的任务号「T-009」 | 本仓库用 T-012，见上 |
| 提示词里的禁止清单 | 比人类指令多列了 `src/scheduler.cjs`、`src/fonts`、README、「不新增依赖」。这些与指令不冲突，按更严的执行：T-012 把整个 `src/`、`electron/`、`test/`、`tools/`、`scripts/`、`assets/` 都列为受保护路径 |

## 5. 人类指令比包多要的东西

人类指令要求「形成完整的首次启动、老用户升级、隐私授权及设置迁移交互规范」。包里的 `IA-AND-FLOWS.md` 对这些只有提纲。补全的版本是本仓库的 `docs/vibehealth/phase05/IA-AND-FLOWS.md`。

## 6. 哪些是原样副本，哪些是本仓库的工作版本

| 主题 | 包内版本（原样，归档） | 本仓库的工作版本 |
|---|---|---|
| 设计规格 | `package/docs/…/DESIGN-SPEC.md` | `docs/vibehealth/phase05/DESIGN-SPEC.md` |
| 设计 tokens | `package/docs/…/DESIGN-TOKENS.json` | `docs/vibehealth/phase05/DESIGN-TOKENS.json`、`DESIGN-TOKENS.md` |
| 信息架构与流程 | `package/docs/…/IA-AND-FLOWS.md` | `docs/vibehealth/phase05/IA-AND-FLOWS.md` |
| 组件与可访问性 | `package/docs/…/COMPONENTS-AND-ACCESSIBILITY.md` | `docs/vibehealth/phase05/COMPONENTS-AND-ACCESSIBILITY.md` |
| 资产盘点 | `package/docs/…/ASSET-INVENTORY.md` | `docs/vibehealth/phase05/ASSET-INVENTORY.md` |
| 未决决策 | `package/docs/…/OPEN-DECISIONS.md` | `docs/vibehealth/phase05/OPEN-DECISIONS.md` |
| 验收清单 | `package/docs/…/ACCEPTANCE.md` | `docs/vibehealth/phase05/ACCEPTANCE.md` |
| 基线决策 | `package/docs/…/BASELINE-DECISION.md` | `docs/vibehealth/phase05/BASELINE-DECISION.md` |
| 05B 门禁 | `package/docs/…/IMPLEMENTATION-GATES.md` | `docs/vibehealth/phase05/IMPLEMENTATION-GATES.md` |
| 渲染记录 | `package/docs/…/VISUAL-RENDER-RECORD.md` | `docs/vibehealth/phase05/VISUAL-RENDER-RECORD.md` |
| 测试报告 | `package/docs/…/PROTOTYPE-TEST-REPORT.md` | `docs/vibehealth/phase05/PROTOTYPE-TEST-REPORT.md` |
| 截图 | `package/design/…/visual-evidence/` | `design/vibehealth/phase05/visual-evidence/` |
| 与 T-002 至 T-005 的差异 | 没有 | `docs/vibehealth/phase05/VISUAL-DIFF-T002-T005.md` |
| 与工程的对照 | 没有 | `docs/vibehealth/phase05/ENGINEERING-ALIGNMENT.md` |
| 任务记录 | `package/work/…/T-009-desktop-experience/` | `work/active/T-012-desktop-experience/` |
