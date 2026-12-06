# T-013 决策记录

只记下游工作依赖、且代码与 Git 解释不了的选择。条目格式照项目记忆协议。编号顺写，后面引用时写「T-013 决策 N」。

## 1. 执行授权的来源与范围

- Question: 谁授权了 Phase 05B 的生产 UI 实施，授权到哪里为止；交付包里那句「我认可」算不算数。
- Decision: 授权来自产品负责人在本会话的直接指令——「根据07-CODEX-PROMPT.md提示词帮我完成」，附交付包 `VibeHealth-Phase05B-Production-UI.zip`（sha256 `1f4dff7dbc55700eeb96351647e3f2e0215a9f31d3821badb827c05764b91f65`）。范围就是该包 `docs/07-CODEX-PROMPT.md` 的 B 节：新增主窗口（Today / Plan / Evidence / Settings）、与托盘 / 快速面板 / 旧设置入口的导航、快速面板按批准基线调整、主窗口的独立最小 preload 与受校验的 IPC、经现行 `src/scheduler.cjs` 读写真实提醒设置、科学依据页只读展示来源元数据、纯逻辑模块 / 测试 / 自检 / 实际截图与清单、Phase 05 文档。不含：三个引擎的真实接线、医学参数、行为历史、云服务、提交、推送、发布。
- Subject or revision: 上述交付包；`work/active/T-013-phase05b-production-ui/task.yaml`。
- Scope and conditions: 包里 `docs/01-BASELINE-APPROVAL.md` 记的产品负责人回复「我认可」，是包的作者对另一次对话的转述，本会话没有观察到原话。按 `AGENTS.md`，转述不单独立据；所以记录里写「批准」时，依据一栏引的都是上面这句当前指令，转述只作旁证并注明是转述。
- Not decided: 视觉一致性（要独立复核）；PD-01/02/03/04/07/10/12/13/14/16；T-002～T-005 的验收。
- Authority or source: direct human instruction，2026-12-05，本会话。

## 2. 批准对象是交付包那份渲染，本机引用指向归档副本

- Question: 提示词要求 `approved_baseline_subject = sha256:f611af09…`，但本机 `design/vibehealth/phase05/visual-evidence/manifest.json` 的哈希是 `4de22ee7…`，对不上。
- Decision: 批准对象照提示词，是 `sha256:f611af097dbe6ae83b6b71d1b3b8d20203ab0476556604f0de4377207f16b7f0`；它的本机引用写成 `docs/vibehealth/phase05/package/design/vibehealth/phase05/visual-evidence/manifest.json`，不照包里草案写的 `design/vibehealth/phase05/visual-evidence/manifest.json`。本机重渲染的 `4de22ee7…` 登记为 T-012 的 `x_local_rerender_subject`。
- Subject or revision: 两份 manifest；`design/vibehealth/phase05/prototype/` 的四个文件。
- Scope and conditions: 核过的事实：归档副本的哈希就是 `f611af09…`；它的七张截图与交付包 `approved-reference/` 里的同名文件逐字节相同；两份清单指向的原型是同一组字节，差别只在截图的字体环境（交付包那边装了 Noto Sans CJK SC）。包是对着公开仓库写的，那边没有本机重渲染这一份，所以草案里的路径在那边是对的。`AGENTS.md` 要求 `sha256:` 的 subject 必须带本机引用，且引用的文件哈希要相符，只能这样写。
- Not decided: 无。
- Authority or source: `AGENTS.md`「A `sha256:` or local-byte subject requires its local ref」；执行者的核对。

## 3. 任务编号用 T-013

- Question: 包里要求新建 `work/active/T-010-phase05b-production-ui/`，并更新 `work/active/T-009-desktop-experience/`。
- Decision: 新记录用 `T-013-phase05b-production-ui`；被更新的桌面体验记录是本机的 `T-012-desktop-experience`。包自带的两份草案原样留在 `docs/vibehealth/phase05/phase05b-package/work/`，只作上下文。
- Subject or revision: `work/active/T-013-phase05b-production-ui/task.yaml`；`project/state.yaml` 的 `active_task`。
- Scope and conditions: 本机的 T-009（intervention-scheduler，已退役）、T-010（companion-agent）、T-011（phase04-closeout）、T-012（desktop-experience）都已存在。同一个号码指向两个任务会让简称失去指代。T-012 的决策记录为同一件事定过同样的做法。
- Not decided: 无。
- Authority or source: 执行者的解读，依据 `AGENTS.md`「一条事实只有一个可写的家」与包里「以当前 Git 与项目记忆为准」的要求。

## 4. 对早先任务保护路径的有界处理

- Question: T-008、T-009、T-010、T-011、T-012 都把 `electron/`、`src/`、`package.json` 等列进各自的 `protected_paths`；Phase 05B 要改的正是其中的几个文件。
- Decision: 保护路径是逐任务的约束，管的是那个任务自己的改动，不是仓库的全局锁（`AGENTS.md`：`active_task` is a recovery focus, not a global lock）。本任务在自己的 `task.yaml` 里逐个列出要改的文件，其余全部列进本任务的 `protected_paths`。被改的既有代码文件只有六个：`electron/main.cjs`、`electron/preload.cjs`（一行）、`src/panel.html`、`src/panel.css`、`src/panel.js`、`package.json`（只动 scripts）；另加 T-012 的两份记录、`project/state.yaml`，以及 `docs/vibehealth/phase05/` 下 README 与三份设计文档里的状态行。`src/health/`、`src/context/`、`src/companion/`、`src/scheduler.cjs`、`src/pet.*`、`src/sprite.js`、`src/poses/`、`src/fonts/`、`src/settings.*`、`src/preview.*`、`assets/`、`tools/`、`scripts/`、`electron/figure.cjs`、`electron/icon.cjs`、`package-lock.json`、原有测试、T-001～T-011 的记录、Phase 00–04 的文档、批准基线的原型与两份视觉证据，仍然受保护。
- Subject or revision: `work/active/T-013-phase05b-production-ui/task.yaml` 的 `scope` 与 `protected_paths`。
- Scope and conditions: 提示词 A.7 预见了这件事，并要求「若仓库协议验证器不允许此类有界覆盖，或发现未解决的真实冲突，先停在治理报告」。核过：协议的检查脚本只校验 `protected_paths` 每一项是不是仓库内的合法路径，不拿它去比对改动过的文件，所以不存在脚本层面的不允许。早先任务里和这些文件有关的未提交改动：`package.json`（T-011 把 Electron 升到 45.6.1，T-010/T-011 加了 companion 的脚本）——本任务只在 `scripts` 里追加，不动别处；其余四个文件在动工前与 HEAD 一致。终验时拿动工前对全部文件算的哈希逐一比对。
- Not decided: 要不要顺手修全量检查里那 7 条既有记录的报错（T-012 交接第 7 节），不在本任务范围。
- Authority or source: direct human instruction（同 1）；`AGENTS.md` 的 Working Boundary。

## 5. 协议取值：一致性状态用 pending，字段用顶层平铺键

- Question: 包里要求 `conformance_status = approved_baseline_pending_implementation`，并把视觉对齐写成一个嵌套的 `visual_alignment:` 块。
- Decision: 不照写。`conformance_status` 用协议的合法值 `pending`；视觉对齐的字段（`approved_baseline_subject`、`approved_baseline_ref`、`implementation_render_subject`、`implementation_render_ref`、`baseline_decision_ref`、`visual_alignment_status` 等）全部写成顶层平铺键。
- Subject or revision: `work/active/T-013-phase05b-production-ui/task.yaml`；`work/active/T-012-desktop-experience/task.yaml`。
- Scope and conditions: 协议检查脚本 `check_project_memory.py` 只接受 `not_required / pending / matched / changes_requested / differences_accepted` 五个值，嵌套块会报 unsupported nested YAML。提示词自己也写了「不要发明状态值」。`pending` 的含义正是「基线已批准、实现已渲染、一致性待复核」。T-012 落地时为同一件事做过同样的修正。
- Not decided: 无。
- Authority or source: `AGENTS.md`「Validate schema 3 / protocol 3.0 records」；检查脚本的 `V3_CONFORMANCE_STATUSES`。

## 6. 主窗口放在顶层 app/，不放进 src/

- Question: 包里推荐 `src/app.html`、`src/app.js`、`src/app/`。
- Decision: 主窗口的渲染层和纯逻辑模块放到新的顶层目录 `app/`（`app/app.html`、`app/app.css`、`app/app.js`、`app/views.js`、`app/assets/`，以及 `routes.cjs`、`settings-policy.cjs`、`snapshot.cjs`、`evidence-index.cjs`、`ipc-policy.cjs`）。`src/` 下只改快速面板的三个文件。
- Subject or revision: `app/`；`test/bubble-font.test.cjs`；`tools/build-font.cjs`。
- Scope and conditions: 现有测试 `test/bubble-font.test.cjs` 要求 `src/` 下所有 `.js / .cjs / .html` 里出现的非 ASCII 字符都在 `src/fonts/glyphs.txt` 里——那是桌宠说话气泡用的霞鹜文楷子集，只有 265 个字。主窗口的文案（「科学依据」「电脑活动感知尚未接入生产路径」「临床审核待完成」……）不可能塞进去。按 `tools/build-font.cjs` 注释里的设计，出了表外的字就该重切字体，但主窗口用的是系统字体，根本不加载这个子集；为了它去动受保护的 `src/fonts/`（还需要原字体文件和 fonttools）是错的，改 `tools/build-font.cjs` 的扫描范围又超出授权。所以让主窗口不落在被扫描的目录里。快速面板留在 `src/`，它新增的文案只用子集里已有的字。
- Not decided: 要不要把那条测试的扫描范围收窄到真正使用语音字体的窗口——那是 `tools/` 与 `test/` 的改动，要另行授权；在此之前，以后往 `src/` 里加带新汉字的 js / html 都会被那条测试拦住。
- Authority or source: 执行者的解读；提示词 C「不改 `src/fonts/`」、D「推荐实现结构」、§7「新增中文文案必须检查 `src/fonts/glyphs.txt`」。

## 7. 视图名：界面写「节奏」，路由 id 用 plan

- Question: 包里通篇写 Today / Plan / Evidence / Settings，路由白名单是 `today / plan / evidence / settings`；批准的原型导航写的是「今日 / 节奏 / 科学依据 / 设置」，产品负责人在 Phase 05A 的指令里也指定视图名用 Rhythm。
- Decision: 界面上给人看的字照批准的原型——「今日」「节奏」「科学依据」「设置」；路由 id 照包里的白名单——`today`、`plan`、`evidence`、`settings`。
- Subject or revision: `app/routes.cjs`。
- Scope and conditions: 两边都不违背：看得见的是已批准的，机器之间传的是包里验收（UI27）要查的。
- Not decided: 无。
- Authority or source: 批准的视觉基线；direct human instruction（Phase 05A，2026-12-05，T-012 决策记录第 1 条）。

## 8. 快速面板：保留六项动作，标签取批准原型里的「打开 VibeHealth」

- Question: 批准原型里的快速面板只有「安静一会儿」「打开 VibeHealth」，去掉了现行的设置、先躲起来、退出，还把倒计时换成了状态文字；包里的数据契约要求保留六项并新增「打开工作台」。
- Decision: 动作照数据契约，六项都在：现在就休息一下、安静一会儿、打开 VibeHealth、设置、先躲起来、退出。入口的标签用批准原型里的「打开 VibeHealth」，不用包里散文写的「打开工作台」。三行状态继续显示真实的提醒计时。
- Subject or revision: `src/panel.html`、`src/panel.js`。
- Scope and conditions: 标签用「打开 VibeHealth」有三个理由：它与批准的截图逐字相同；「工作台」三个字不在字体子集里（见 6）；主窗口在别处也一直叫 VibeHealth。窗口仍是 260×334，`.panel` 的量测、贴人物轮廓的摆位算法、`data-panel` 的既有键名都不变。
- Not decided: 无。
- Authority or source: 交付包 `docs/03-SCREEN-DATA-CONTRACTS.md` §6；批准的视觉基线。

## 9. 快照推送复用主进程的 1 秒时钟，渲染端不设计时器

- Question: 主窗口要显示倒计时，而现行的广播（`state:update`）只在休息、余辉和阶段变化时每秒发，平时不发。
- Decision: 主窗口用独立的 `app:snapshot` 消息。每次 `broadcast()` 之后推一次；主进程原有的 1 秒 `tick` 之后，如果主窗口可见，再推一次。渲染端不建任何 interval，只按收到的快照画，并在两次快照之间按本机时钟做纯展示的插值。
- Subject or revision: `electron/main.cjs` 的 `pushSnapshot`；`app/app.js`。
- Scope and conditions: 数据契约要求「不在每个页面独立创建高频 interval；复用主进程现有广播」并允许「渲染端做纯展示插值」。不新开定时器，沿用主进程已有的那一拍；窗口不可见时不推。插值只在「待机、没安静、没躲起来」时做，这正是现行 `scheduler.tick` 会扣减计时的条件；其余阶段计时本来就是停的。快照里带着主进程取的 `now`，渲染端用同一个本机时钟算差值，不受消息延迟影响。
- Not decided: 无。
- Authority or source: 交付包 `docs/03-SCREEN-DATA-CONTRACTS.md` §7。

## 10. 主窗口只读、改设置、切安静；不放提醒动作

- Question: 主窗口要不要提供「开始休息 / 稍过一会儿 / 这回先不用」这类动作。
- Decision: 不放。主窗口的 IPC 只有四个：取快照、订阅快照、改设置、切安静。「现在就休息一下」只在快速面板（沿用现有的 `rest:start`）。当前提醒卡片只显示现行气泡的文案和状态，并提示去桌宠气泡里回应。
- Subject or revision: `electron/app-preload.cjs`；`app/ipc-policy.cjs`。
- Scope and conditions: 授权范围（提示词 B）写的是「通过现有 `src/scheduler.cjs` 读取 / 更新当前真实提醒设置与状态」，没有给主窗口提醒动作；验收 UI28 要求不允许渲染端传入任意 scheduler action。少一条通道就少一分面。
- Not decided: 将来要不要在主窗口里回应提醒——属于 PD-04 附近的交互决定。
- Authority or source: 执行者的解读，取最窄的授权范围。

## 11. 给现有 preload 加一行 openMain

- Question: 快速面板用的是和桌宠、旧设置窗口共用的 `electron/preload.cjs`，它没有调用新通道 `main-window:open` 的方法。
- Decision: 在 `electron/preload.cjs` 里追加一个方法 `openMain`，一行。不另写一份面板专用的 preload。主进程一侧，这个通道只接受来自快速面板窗口的调用。
- Subject or revision: `electron/preload.cjs`；`electron/main.cjs` 的 `registerIpc`。
- Scope and conditions: 包里的 scope 没有列这个文件，是漏算：面板要用新通道，就得有人暴露它。共用 preload 的另外两扇窗口（桌宠、旧设置）因此也看得见这个方法，但主进程按 sender 的窗口拒掉，不是面板发来的一律不执行。快速面板的「打开 VibeHealth」在回退模式（`VIBEHEALTH_LEGACY_UI=1`）下打开旧的设置窗口。
- Not decided: 无。
- Authority or source: 执行者的取舍：最小的既有文件改动 + 主进程硬校验。

## 12. 回退路径：主窗口建不出来或加载失败时回到旧设置窗口

- Question: 「保留旧 `src/settings.html/js/css` 作为 fallback」怎么落实。
- Decision: 三层。第一层，`settings:open`（托盘「设置」、面板「设置」）改为打开主窗口的设置页；主窗口创建或加载失败时记下错误并打开旧设置窗口。第二层，环境变量 `VIBEHEALTH_LEGACY_UI=1` 让整个主窗口入口停用：托盘不出现「打开 VibeHealth」，「设置」直接开旧窗口——给回滚和诊断用。第三层，旧设置窗口的代码、页面和 preload 用法一个字不改。
- Subject or revision: `electron/main.cjs` 的 `openMain`、`openSettings`、`openLegacySettings`。
- Scope and conditions: `electron/main.cjs` 里原本的 `openSettings` 函数体原样改名为 `openLegacySettings`，没有别的改动。
- Not decided: 无。
- Authority or source: 交付包 `docs/02-PHASE05B-IMPLEMENTATION-SPEC.md` §3.3、`docs/05-MIGRATION-AND-ROLLBACK.md` §3。

## 13. 实现相对批准原型的差异，是哪些、为什么

- Question: 实现截图不会和批准的截图一模一样，哪些差异是有意的。
- Decision: 五类，都写进实现报告，留给一致性复核逐项过。（一）可访问性：正文不小于 13px、文字对比度达到 AA、开关有名称和状态、有焦点样式、尊重减少动态效果——这些是原型实测到的缺陷，批准时就知道要修。（二）数据：演示数据换成真实设置或解释性空状态，原型里的「演示数据」戳、「候选干预示意」、完成率一类的东西都不出现。（三）范围：设置页只放真实存在的开关，没有「电脑活动估计」「手动工作时段」「本地行为记录」；「模型与记忆」只留一页说明、没有任何控件；主窗口没有角色，只有鲸尾标记。（四）窗框：主窗口用系统原生窗框，没有原型的 24px 圆角外壳；默认 1120×780，不是原型截图的 1600×1000 画布。（五）桌宠：气泡和人物一个字节没动，所以批准原型里「桌面伴侣」那张图上更宽的气泡不会出现。
- Subject or revision: `design/vibehealth/phase05/implementation-evidence/implementation-manifest.json`。
- Scope and conditions: 英文小标（WORKSPACE、YOUR COMPANION 等）和口号照批准的原型保留，标了 `lang="en"`；正式品牌名未定是 PD-08 的事。token 的名字用 `DESIGN-TOKENS.json` 的键（porcelain、dress、mist_blue……）。
- Not decided: 以上差异接不接受，由一致性复核定。
- Authority or source: `docs/vibehealth/phase05/OPEN-DECISIONS.md` 的 D01、D02、D16、D17；`COMPONENTS-AND-ACCESSIBILITY.md` §4；交付包的数据契约。

## 14. 自检与取证脚本单独成文件，只在自检模式下加载

- Question: `electron/main.cjs` 里已经有一段很长的 `runSelftest`，主窗口的自检和截图再塞进去会更长。
- Decision: 新增 `electron/selftest-app.cjs`，导出主窗口自检和截图取证两个函数；`main.cjs` 只在带 `--selftest` 或 `--shot-app` 时 `require` 它。正常运行时不加载。
- Subject or revision: `electron/selftest-app.cjs`；`electron/main.cjs`。
- Scope and conditions: 包的 scope 只列了 `app-preload.cjs` 与 `main.cjs`，这是多出来的一个文件，性质是测试与取证工具，不在运行路径。
- Not decided: 无。
- Authority or source: 执行者的取舍。

## 15. 交接文件另起名字

- Question: 包里草案把交接写成 `docs/vibehealth/phase05/PHASE05B-HANDOFF.md`。
- Decision: 本任务的交接写成 `docs/vibehealth/phase05/PHASE05B-IMPLEMENTATION-HANDOFF.md`。`PHASE05B-HANDOFF.md` 是 T-012 交给 Phase 05B 的交接，原样保留。
- Subject or revision: 两个文件。
- Scope and conditions: 包的作者不知道本机已经有这个文件（它是对着公开仓库写的）。覆盖它等于重写旧任务的历史。
- Not decided: 无。
- Authority or source: 提示词「不要擅自删除或重写旧任务历史」。

## 16. 实现清单用 screens 作键

- Question: `implementation-manifest.json` 的清单键叫什么。
- Decision: 用 `screens`，列出字典数组。批准的那份清单用的是 `screenshots`。
- Subject or revision: `design/vibehealth/phase05/implementation-evidence/implementation-manifest.json`。
- Scope and conditions: 协议检查脚本只认 `frames / screens / nodes / surfaces / pages` 五个键里的非空列表。现在的 `conformance_status` 是 `pending`，脚本不检查；将来下结论时会拿两份清单当视觉产物校验，实现这份要能过。批准那份过不了（见 `BASELINE-DECISION.md` 的说明），不能为了通过检查去改被批准的文件。
- Not decided: 将来怎么让批准那份清单通过脚本的校验。
- Authority or source: `check_project_memory.py` 的 `v3_validate_visual_artifact`。

## 17. 取证前把鼠标指针移开，截图只取决于代码

- Question: 同一份代码两次取证，`app-evidence.png` 的哈希不一样。
- Decision: 每张截图之前，取证脚本往目标窗口送一次指针移动事件，落在窗口左上角的空白处（那里只有移出屏幕的「跳到主要内容」链接）。主窗口的截图因此不取决于取证时真实的鼠标停在哪。
- Subject or revision: `electron/selftest-app.cjs` 的 `parkPointer`。
- Scope and conditions: 起因是真实的鼠标正停在科学依据页的列表上，第三行带了悬停样式，约 7.9 万个像素不同。移开之后，同一份代码重复取证，10 张里 9 张每次都逐字节相同；剩下的 `app-plan-min.png`（最小尺寸的节奏页）在各次结果之间有 6 个像素各差 1 级，落在右下角「睡前收尾」开关圆钮的边缘上——这个圆弧边缘有两种可能的光栅化结果，取决于重绘时机——不是界面差异。快速面板与桌宠的合成图是另一回事：透明窗口经 `capturePage` 取出后 alpha 有残留，窗口矩形比底色深约 2%（R228→223），写在了实现报告里。
- Not decided: 无。
- Authority or source: 执行者的取舍，为的是 `implementation_render_subject` 能复现。

## 18. 实现渲染 subject 绑真实系统缩放的那份清单

- Question: 取证有三组——本机真实缩放 150%，强制缩放 100% 与 125%——`implementation_render_subject` 绑哪一份。
- Decision: 绑真实系统缩放 150% 的 `design/vibehealth/phase05/implementation-evidence/implementation-manifest.json`。`scale-100/`、`scale-125/` 两组登记为 `x_scale100_render_subject`、`x_scale125_render_subject`，只作对照。
- Subject or revision: 三份 `implementation-manifest.json`。
- Scope and conditions: 强制缩放用的是 Chromium 的 `force-device-scale-factor`，只改渲染比例，不是改过的 Windows 显示设置，字体度量和亚像素排布与真实的 100% / 125% 系统设置不完全一样。它能说明布局在不同缩放下不坏，不能代替验收 UI38 要求的系统缩放实测——那一项只有 150% 算实测。三份清单都带 `captured_at` 时间戳，重跑 `npm run shot:app` 会得到新的哈希，届时 T-013 与 `BASELINE-DECISION.md` 里的 subject 要跟着改。
- Not decided: 200%、多显示器、真实的系统 100% / 125%。
- Authority or source: 执行者的取舍；交付包 `docs/06-ACCEPTANCE.md` UI38 的「其余未测如实标记」。
