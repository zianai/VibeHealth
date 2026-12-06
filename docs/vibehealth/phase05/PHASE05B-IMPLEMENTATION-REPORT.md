# Phase 05B — 实施报告

日期：2026-12-05。任务：T-013（`work/active/T-013-phase05b-production-ui/`）。依据：产品负责人的指令「根据07-CODEX-PROMPT.md提示词帮我完成」，附交付包 `VibeHealth-Phase05B-Production-UI.zip`（sha256 `1f4dff7dbc55700eeb96351647e3f2e0215a9f31d3821badb827c05764b91f65`，原样副本在 `phase05b-package/`）。结构照交付包的报告模板（`phase05b-package/work/IMPLEMENTATION-REPORT-TEMPLATE.md`）。

**一句话结论。** 已批准的 Quiet Atelier 视觉基线已经落实为能运行的 Electron 生产 UI：新的主窗口（今日 / 节奏 / 科学依据 / 设置）、托盘与快速面板的入口、按基线改版的快速面板。全部在本机工作树里，没有提交、推送、发布。自动化验证全部通过；**视觉一致性没有人审过**，`conformance_status` 是 `pending`，等产品负责人看实际截图。

## 1. 精确对象

- Base HEAD：`51e3d35afd413d9fc8e2048f8820041d7bd6f66b`
- Working branch / worktree：`main`（动工时与 `origin/main` 一致），`E:\projects\VibeHealth`，单工作树，没有建分支或 worktree。
- Git status before：工作树带着未提交的改动，全部来自早先的任务，本任务原样保留。受跟踪且已改的 9 个：`README.md`、`docs/vibehealth/phase01/DECISIONS.md`、`docs/vibehealth/phase03/{ACCEPTANCE,CAPABILITY-MATRIX,PLATFORM-VALIDATION}.md`、`package-lock.json`、`package.json`、`project/state.yaml`、`tools/make-sheets.js`；未跟踪的：`design/`、`docs/vibehealth/phase04/`、`docs/vibehealth/phase05/`、`scripts/companion-sim.cjs`、`src/companion/`、`test/companion/`、`work/active/T-009`～`T-012`。动工前快照在 `.baseline/phase05b-2026-12-05/`（只在本机，被 `.git/info/exclude` 排除）。
- Git status after：以上不变，加上本任务的改动（第 2 节）。暂存区为空，没有 stash，没有新的提交，HEAD 仍是 `51e3d35`。
- Approved baseline subject：`sha256:f611af097dbe6ae83b6b71d1b3b8d20203ab0476556604f0de4377207f16b7f0`（本机引用 `docs/vibehealth/phase05/package/design/vibehealth/phase05/visual-evidence/manifest.json`；批准记录 `BASELINE-DECISION.md`）
- Implementation render subject：`sha256:b388e47fef57f267d7b65e7be8e7a9dda44cc443ef59c506658f06a06b60c2de`（`design/vibehealth/phase05/implementation-evidence/implementation-manifest.json`，本机真实系统缩放 150%）。补充对照：强制缩放 100% `sha256:ef535e082500cea8fd003ebcd320d09ef152dcb54f2f532791835117b9c5ba8a`、125% `sha256:e5c43ee6cb9e3544c3dcb4c8bdad511004ee06b5398d4c9c677c064278f4eaa5`。

## 2. 实际变更

### 新增

| 位置 | 内容 |
|---|---|
| `app/app.html`、`app/app.css`、`app/app.js`、`app/views.js`、`app/assets/whale-tail.svg` | 主窗口的页面、样式与渲染层。鲸尾标记与批准原型里的同名文件逐字节相同 |
| `app/routes.cjs`、`app/settings-policy.cjs`、`app/snapshot.cjs`、`app/evidence-index.cjs`、`app/ipc-policy.cjs` | 纯逻辑：路由白名单、设置补丁校验、快照（view-model）、科学依据索引（只留元数据）、IPC 的通道与发送方策略 |
| `electron/app-preload.cjs` | 主窗口专用的 preload，只暴露取快照、订阅快照、订阅导航、改设置、切安静 |
| `electron/selftest-app.cjs` | 主窗口自检与截图取证脚本。只在 `--selftest`、`--shot-app` 下被加载，正常运行时不在内存里 |
| `test/app/`（6 个文件） | 50 条测试：纯逻辑 32 条，源码契约 18 条 |
| `design/vibehealth/phase05/implementation-evidence/`（36 个文件） | 三组实际运行截图各 10 张，各带 `implementation-manifest.json` 与 `measurements.json` |
| `docs/vibehealth/phase05/phase05b-package/`（11 个文件） | 交付包独有文件的原样副本 |
| `docs/vibehealth/phase05/PHASE05B-IMPLEMENTATION-REPORT.md`、`PHASE05B-TEST-LOG.md`、`PHASE05B-ACCEPTANCE.md`、`PHASE05B-IMPLEMENTATION-HANDOFF.md` | 本报告、测试日志、验收矩阵、交接记录 |
| `work/active/T-013-phase05b-production-ui/`（2 个文件） | 任务记录与决策记录 |

### 修改

被改的既有代码文件只有六个：

| 文件 | 改动 |
|---|---|
| `electron/main.cjs`（+256 / −20） | 主窗口的创建与生命周期；托盘菜单模板（多一项「打开 VibeHealth」）；四个主窗口 IPC 与 `main-window:open`，每个先过发送方与参数校验；快照推送；`--shot-app` 取证模式；回退模式。`openSettings` 的原函数体改名为 `openLegacySettings`，内容不变；`updateSettings` 从 IPC 处理器里提为模块级函数，逻辑不变。**没有碰** `state.json` 的读写、躲起来的逻辑、退出逻辑、桌宠与面板窗口的构造 |
| `electron/preload.cjs`（+1） | 追加一个方法 `openMain`，供快速面板调用新通道 |
| `src/panel.html`（+5 / −4） | 快速面板的结构：品牌标、会话页签、三行状态、六个动作 |
| `src/panel.css`（+117 / −94） | 快速面板按批准基线改版：深蓝渐变卡片、字号不小于 13px、对比度达 AA、焦点样式。窗口与卡片尺寸、定位用到的量测钩子不变 |
| `src/panel.js`（+2 / −1） | 多一个分支：「打开 VibeHealth」调用 `window.pet.openMain()` |
| `package.json`（只动 `scripts`） | 追加 `test:app`、`shot:app`、`selftest:legacy`，并在 `test` 末尾追加 `&& npm run test:app`。`test:companion`、`sim:companion`、Electron 45.6.1 是动工前就有的未提交改动，不是本任务的 |

另改的记录：`project/state.yaml`（恢复焦点指向 T-013）；T-012 的 `task.yaml` 与 `decisions.md`（批准绑定、过期交接标为不再当前）；`BASELINE-DECISION.md`（重写为批准记录）；`docs/vibehealth/phase05/README.md` 与三份设计文档的状态行。

### 未修改的保护路径

`src/health/`、`src/context/`、`src/companion/`、`src/scheduler.cjs`、`src/pet.js`、`src/pet.html`、`src/pet.css`、`src/sprite.js`、`src/poses/`、`src/fonts/`、`src/settings.*`、`src/preview.*`、`assets/`、`tools/`、`scripts/`、`electron/figure.cjs`、`electron/icon.cjs`、`package-lock.json`、根目录 `README.md`、`.gitignore`、`AGENTS.md`、原有测试、批准基线的原型与两份视觉证据、Phase 00–04 的文档、T-001～T-011 的记录。

证据：动工前对全部 233 个受跟踪与未忽略文件算了 SHA-256，收尾时逐一比对，结果在 `PHASE05B-IMPLEMENTATION-HANDOFF.md`。原批准清单 `docs/vibehealth/phase05/package/design/vibehealth/phase05/visual-evidence/manifest.json` 一个字节没动。

### 设计里的各部分，实现了多少

| 设计里的部分 | 状态 | 说明 |
|---|---|---|
| 主窗口壳：侧栏导航、顶栏、页脚、「本地优先」标记 | 已实现 | 系统原生窗框；默认 1120×780，最小 920×640；顶栏的「⋯」是「更多设置」，跳到设置页 |
| 今日：问候与模式标签、电脑活动感知卡、伴侣卡、健康节奏三张卡、当前提醒卡、行为记录卡 | 已实现 | 演示数据换成真实设置与解释性空状态；电脑活动感知显示未知 / 尚未接入 |
| 节奏：四条规则卡（开关、间隔、时长、推迟、睡前时间） | 已实现 | 选项值就是现行调度器支持的范围 |
| 科学依据：审核状态提示、来源列表、详情 | 已实现 | 只读的来源元数据；没有结论与数值 |
| 设置：常规、提醒、安静、隐私与数据、模型与记忆五个页签 | 部分实现 | 只放真实存在的开关。原型里的「电脑活动估计」「手动工作时段」「本地行为记录」没有真实功能，不放控件；后两个页签只有说明 |
| 快速面板 | 已实现 | 按批准基线改版；按数据契约保留六项动作与提醒计时。与原型不同：原型只留两项动作并把倒计时换成状态文字 |
| 桌宠与气泡 | 未改 | 本阶段不动，所以批准原型里「桌面伴侣」那张图上更宽的气泡没有出现 |
| 主窗口里的提醒动作、行为历史、电脑活动感知、Companion 对话 | 未实现 | 不在授权范围内；页面上明确写着没有 |

## 3. 数据与兼容

- **legacy settings / defaults**：`DEFAULT_SETTINGS` 一个值没改，`src/scheduler.cjs` 的哈希动工前后相同。主窗口改设置走的是 `scheduler.updateSettings`，与旧设置窗口同一条路；补丁先过校验——必须是普通对象，键在现行调度器支持的 12 个键里，类型与范围与调度器一致，出现未知键整包拒绝、不会悄悄丢掉。测试断言每个被接受的补丁产生的设置与直接调用 `scheduler.updateSettings` 逐项相同。
- **quiet / hidden**：主窗口的「安静」开关调用的是面板一直在用的 `setQuiet` → `scheduler.setQuiet`，桌宠照常切到 `pose-still`；通道只接受布尔值。主窗口没有任何改 hidden 的通道。
- **state.json**：形状、键、默认值都没动。落盘仍是原来的 `persistSoon` → `save()`，内容是 `{ settings, runtime }`。没有迁移，没有新文件。
- **Health / Context / Companion status**：都没有接入。快照里是常量：Health `NOT_INTEGRATED`（临床审核待完成）、Context `NOT_CONNECTED`（未知）、Companion `NOT_IMPLEMENTED`；`actual_*` 全为 `null`。页面文案是「尚未接入生产路径，当前无法可靠判断」「临床审核待完成」「不会调用任何模型 API」。Phase 03 的 G35 仍是 BLOCKED，没有运行 `scripts/context-probe.cjs --opt-in`。

主窗口的 IPC：

| 通道 | 方向 | 允许的发送方 | 校验 |
|---|---|---|---|
| `app:get-snapshot` | 渲染端调用 | 主窗口 | — |
| `app:settings:update` | 渲染端调用 | 主窗口 | 对象、键白名单、类型与范围 |
| `app:quiet:set` | 渲染端调用 | 主窗口 | 必须是布尔值 |
| `main-window:open` | 渲染端调用 | 快速面板 | 路由白名单 `today / plan / evidence / settings` |
| `app:snapshot`、`app:navigate` | 主进程推送 | — | 渲染端只能订阅 |

除此之外没有可调用的通道。发送方按窗口对象识别，不是面板发来的 `main-window:open` 一律不执行。

## 4. 测试

原始输出与逐段断言说明在 `PHASE05B-TEST-LOG.md`。

- **npm test**：退出码 0，316 通过、0 失败。动工前是 266（31 + 107 + 53 + 75），一条没退；新增 `test:app` 50 条。
- **npm run selftest**：退出码 0，`ok: true`，47 条记录——原有 23 条桌宠断言原样通过，新增 24 条主窗口断言。`npm run selftest:legacy`（回退模式）：退出码 0，`ok: true`，25 条。
- **新增测试**：纯逻辑 32 条（路由 4、设置校验 7、快照 7、证据索引 6、IPC 策略 8），源码契约 18 条。
- **未运行 / 阻塞**：真人点击托盘与从托盘退出、读屏软件、系统「减少动画」、多显示器、真实的系统 100% / 125% / 200% 缩放、macOS、视觉一致性审查。逐条状态见 `PHASE05B-ACCEPTANCE.md`：UI01–UI42 里 PASS 39、NOT_RUN 3（UI08、UI35、UI42）；G51–G58 里 PASS 6、部分通过 2（G55、G57）；FAIL 0，BLOCKED 0。

## 5. Electron 实际视觉证据

- OS / build：Windows 10.0.26200 x64。
- Electron version：45.6.1（Chromium 156.0.8078.129）。这是 T-011 留下的未提交升级，不是本任务升的。
- viewport / DPI：主窗口内容区 1120×782（请求 1120×780，窗框取整），最小 921×642；显示器 4K，系统缩放 150%，折算 144 DPI。快速面板 260×334，桌宠 300×360。
- Screenshot manifest：`design/vibehealth/phase05/implementation-evidence/implementation-manifest.json`。十张图：今日、节奏、科学依据、设置（默认窗口）；今日、节奏、设置（最小窗口）；快速面板；桌面伴侣（待机、护眼提醒）。每张记了路径、内容区尺寸、图像尺寸、字节数、SHA-256；清单另记环境、显示器、种子状态、16 个源文件的哈希与页面内量测结果。两组强制缩放的对照在 `scale-100/`、`scale-125/`。
- SHA-256：`b388e47fef57f267d7b65e7be8e7a9dda44cc443ef59c506658f06a06b60c2de`（另两组见第 1 节）。
- 与 approved baseline 的差异，留给一致性复核逐项过：
  1. **批准时就带着的可访问性修正**：原型实测 179 段文字小于 13px、153 段对比度不到 AA、6 个开关没有名称、没有焦点样式。实现里正文不小于 13px、文字对比度达 AA、开关有名称和状态、有焦点样式。所以字会大一些，颜色比原型深一些。
  2. **数据契约**：原型里的演示数据（会话时长 02h 14m、覆盖率、时间线、候选干预）换成真实设置或解释性空状态；「演示数据」一类的标记不出现。
  3. **范围**：设置页没有「电脑活动估计」「手动工作时段」「本地行为记录」的控件；主窗口里没有人物，只有鲸尾标记。
  4. **窗框**：系统原生窗框，没有原型截图的 24px 圆角外壳；画布是 1120×780，不是原型截图的 1600×1000。
  5. **桌宠**：气泡与人物没动，批准原型里更宽的气泡不会出现。
  6. **快速面板**：按数据契约保留六项动作和提醒计时，批准原型里只有两项、显示的是状态文字。

  英文小标（WORKSPACE、YOUR COMPANION 等）与口号照批准的原型保留；正式品牌名未定是 PD-08 的事。
- 人工复核状态：**没有人复核过。** `conformance_status: pending`。验收收尾（T-014）留下一份 `review.md`，是实施者的功能自检，不是对视觉一致性的复核。

## 6. 验收

**验收收尾（T-014，2026-12-05）之后的状态。** 同一个执行者按产品的正常启动路径做了一轮实际运行验收（不是 `--selftest` 模式，实现文件没有改）。`PHASE05B-ACCEPTANCE.md` 逐条列出 UI01–UI42 与 G51–G58 的状态与证据路径。合计：UI 里 PASS 39（其中 UI04、UI21、UI26、UI27、UI28、UI32 只有测试或自检证据）、PARTIAL 2（UI09、UI35）、NOT_RUN 1（UI42）；G 里 PASS 6、PARTIAL 2（G55、G57）。

实施时留下的 NOT_RUN（从托盘退出、操作「先躲起来」）与 UI05 的保留（托盘入口只调了菜单项）里能由执行者做的部分，这一轮都补上了实测；减少动画用 Chromium 的媒体特性模拟测过，系统级的仍待人工。实测同时发现了五处此前没有记录的问题（D-1 到 D-5）：D-1 到 D-3 是旧版本就有的桌宠行为（D-1、D-3 在旧版上实测相同），D-4、D-5 出在新的主窗口上（一处是平台层面的行为，待真实鼠标确认；一处是设计观察）。都没有修，详见验收文件第 6 节。

**UI42（视觉一致性审查）没有通过，也没有人审过。** 没有把「设计存在」写成「实现通过」。这一轮留下的 `review.md` 是实施者的功能自检，不是独立复核，也不是视觉一致性审查。

## 7. 回滚

- 本任务文件范围：第 2 节的新增与修改。
- 回滚步骤。工作树里有早先任务的大量未提交改动，**不要**用 `git reset --hard`、`git checkout -- .`、`git stash`、`git clean`，那些会把别的任务的成果一起抹掉。逐文件来：
  1. **只回退主窗口、保留新面板**（最轻）：设置环境变量 `VIBEHEALTH_LEGACY_UI=1` 再启动。托盘不出现「打开 VibeHealth」，「设置」与面板的入口都回到旧设置窗口。不用改任何文件。
  2. **回退代码**：
     - `git checkout -- electron/main.cjs electron/preload.cjs src/panel.html src/panel.css src/panel.js`。这五个文件动工前与 HEAD 一致，恢复到 HEAD 就是回到动工前。
     - `package.json` 动工前已有别的未提交改动，不能整体恢复。手动删掉 `test:app`、`shot:app`、`selftest:legacy` 三条，并把 `test` 末尾的 `&& npm run test:app` 去掉；或者参照 `.baseline/phase05b-2026-12-05/tracked.patch`。
     - 删除新增的文件与目录：`app/`、`electron/app-preload.cjs`、`electron/selftest-app.cjs`、`test/app/`、`design/vibehealth/phase05/implementation-evidence/`、`work/active/T-013-phase05b-production-ui/`，以及 `docs/vibehealth/phase05/` 下的 `PHASE05B-*.md` 与 `phase05b-package/`。
  3. **记录**：`project/state.yaml` 的 `active_task` 改回 `T-012-desktop-experience`。T-012 的两份记录与 `BASELINE-DECISION.md` 是批准记录；回滚代码不等于撤销批准，按需处理。
- 是否影响用户数据：不影响。`state.json` 的形状、键、默认值都没变，没有迁移，没有新增文件。回退后旧版本读得懂回退前写下的设置。验收收尾里这一点用真实进程验证过：旧版在新版存档上启动、运行 30 秒后原样写回，设置逐项相同；回退模式（第 1 步）也实际启动过。回退不会改变验收发现的 D-1 到 D-3：D-1、D-3 在旧版上实测相同，D-2 的相关代码相对 HEAD 没有改动。

## 8. 外部效果

- commit：none
- push：none
- PR：none
- release / publication：none

没有安装、升级或移除依赖；没有改 `package-lock.json`；没有联网、没有调用模型 API；没有读写真实用户的 `state.json`（自检与取证用系统临时目录下的独立 userData）。任务记录里写的是 `external_effects: none`。

## 9. 后续条件

- **Phase 04 / Health / Context 接入门禁**：没有变化。G35 仍是 BLOCKED；三个引擎都没有接入启动路径；主窗口对它们只显示「未接入」。要接，得另开任务、另拿授权，并遵守各自的门禁。
- **视觉一致性**：等产品负责人看实际截图。要下结论（`matched` 或 `differences_accepted`），需要一份独立复核记录（`review.md`，front matter 绑定批准基线 `sha256:f611af09…` 与实现渲染 `sha256:b388e47f…`）。现有的 `review.md` 是验收收尾留下的实施者功能自检，不能当作这一份。第 5 节的六类差异逐项过。之后重新取证会让实现 subject 失效，两个记录里的哈希要跟着改。
- **验收收尾发现的问题**（都不在本任务的改动范围里引入，也没有修）：D-1 缩放不同的副屏上鼠标划过桌宠时窗口跳位；D-2 桌宠能被拖到看不见的地方、托盘找不回；D-3 拖动后桌宠窗口尺寸漂移并落盘；D-4 主窗口在两块缩放不同的屏幕间往返后尺寸不保持；D-5 默认窗口高度在 1080p @125% 的屏幕上放不下工作区。证据与建议在 `PHASE05B-ACCEPTANCE.md` 第 6 节；修不修、排在哪，待产品负责人决定。
- **校验器的一处已知缺口**：协议的检查脚本只认清单里的 `frames / screens / nodes / surfaces / pages` 键，被批准的清单用的是 `screenshots`。现在 `conformance_status` 是 `pending`，脚本不检查；将来下结论时，脚本会对那份清单报「不是受支持的视觉清单形态」。到那时要么另存一份键名合规的包装清单（内容不变，subject 仍指原文件），要么扩展脚本；不能改被批准的文件。已用脚本里的函数预演过：实现的三份清单都能通过，批准的那份通不过。
- **待产品负责人决策**：PD-01、PD-02、PD-03、PD-04、PD-07、PD-08、PD-10、PD-12、PD-13、PD-14、PD-16，以及桌宠一侧那几处变更（`OPEN-DECISIONS.md` 的 D06、D08、D10）要不要跟进。本任务没有替任何人定。
- **主窗口里回应提醒**：现在只能在桌宠气泡或快速面板里回应，主窗口只显示。要不要在主窗口里也放，属于 PD-04 附近的交互决定。
- **handoff**：`PHASE05B-IMPLEMENTATION-HANDOFF.md`（T-013）。交付包里写的「T-010 handoff」在本机就是这一份。

## 10. 执行者做的、产品负责人可以否决的解读

交付包是对着公开仓库写的，有几处与本机对不上；下面是本任务的处理，每一条的依据在 `work/active/T-013-phase05b-production-ui/decisions.md`。

1. **批准的依据**：记录里写「批准」时，依据是本会话的直接指令。交付包 `docs/01-BASELINE-APPROVAL.md` 里产品负责人回复「我认可」是包的作者对另一次对话的转述，本会话没有观察到原话，只作旁证。
2. **任务编号**：新任务是 T-013，不是包里写的 T-010；桌面体验任务是 T-012，不是 T-009。本机的这些号码已被占用。
3. **批准对象的本机引用**：指向归档副本 `docs/vibehealth/phase05/package/…/manifest.json`（哈希 `f611af09…`）。本机重渲染的那份（`4de22ee7…`）只作对照。
4. **协议取值**：`conformance_status` 用合法值 `pending`，不是包里写的 `approved_baseline_pending_implementation`；任务状态是 `awaiting-human-review`。视觉对齐的字段写成顶层平铺键。
5. **主窗口放在顶层 `app/`**，不在包里推荐的 `src/`。原因是现有测试要求 `src/` 下所有非 ASCII 字符都在桌宠气泡的字体子集里，主窗口的文案不可能塞进去，而字体目录受保护。
6. **交接文件名**：`PHASE05B-IMPLEMENTATION-HANDOFF.md`，不覆盖 T-012 留下的 `PHASE05B-HANDOFF.md`。
7. **比包里的 scope 多出的两个文件**：`electron/preload.cjs` 加一行（面板要调用新通道就得有人暴露）；新增 `electron/selftest-app.cjs`（测试与取证工具，不在运行路径）。
8. **文案**：面板入口叫「打开 VibeHealth」（批准原型里的字），不是包里散文写的「打开工作台」；导航写「节奏」，路由 id 是 `plan`。
9. **主窗口不放提醒动作**：取的是最窄的授权范围。

## 11. 怎么自己看

```bash
npm start
```

启动后右键点托盘图标 →「打开 VibeHealth」，或右键点桌宠 → 快速面板 →「打开 VibeHealth」。想对比回退模式：设 `VIBEHEALTH_LEGACY_UI=1` 后再启动。

截图在 `design/vibehealth/phase05/implementation-evidence/`，批准的截图在 `docs/vibehealth/phase05/package/design/vibehealth/phase05/visual-evidence/`。重新取证：`npm run shot:app`（会改写清单与哈希）。

**本专项不提交、不推送、不发布。** 验收收尾（T-014）的结论：功能与兼容性层面可以进入人工签收；正式签收还差视觉一致性审查（UI42）、人工验收，以及产品负责人对验收发现的裁决，其中 D-1（副屏上桌宠跳位）直接影响多屏用户。Phase 04 Companion Agent 的实际接入仍不在可以开始的状态。
