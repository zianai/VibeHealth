# Phase 05B — 测试与取证日志

日期：2026-12-05。任务：T-013（`work/active/T-013-phase05b-production-ui/`）。对象：工作树，基于 HEAD `51e3d35afd413d9fc8e2048f8820041d7bd6f66b`（`main`，与 `origin/main` 一致），带着未提交的改动。

本文件第 1–6 节是实施阶段（T-013）的摘要。那一阶段的原始日志只在本机 `.baseline/phase05b-2026-12-05/`，被 `.git/info/exclude` 排除，不入库；这个目录不被协议当作权威，要复核就重跑下面的命令。验收收尾（T-014）的原始输出不一样：它们在仓库里的 `design/vibehealth/phase05/acceptance-evidence/`，见第 7 节。

## 环境

| 项 | 值 |
|---|---|
| 系统 | Windows 10.0.26200 x64 |
| Electron | 45.6.1（Chromium 156.0.8078.129，内置 Node 24.23.0） |
| 系统 Node / npm | 24.11.1 / 11.6.2 |
| 显示器 | 4K（3840×2160），系统缩放 150%，即 2560×1440 DIP、折算 144 DPI；工作区 2560×1392 |
| 用户数据 | 自检与取证用系统临时目录下的独立 userData（`vibehealth-selftest`、`vibehealth-shot-app`），不读写真实用户的 `state.json` |

## 1. `npm test`

`npm test` 即 `test:legacy && test:health && test:context && test:companion && test:app`。

| 套件 | 动工前 | 动工后 |
|---|---|---|
| `test:legacy`（scheduler、figure、bubble-font） | 31 通过 | 31 通过 |
| `test:health` | 107 通过 | 107 通过 |
| `test:context` | 53 通过 | 53 通过 |
| `test:companion` | 75 通过 | 75 通过 |
| `test:app`（新增，6 个文件） | — | 50 通过 |
| 合计 | 266 通过，0 失败 | 316 通过，0 失败 |
| 退出码 | 0 | 0 |

动工后五个套件的 cancelled、skipped 都是 0，也没有标记为「已知未修、暂不计入」的用例。五个汇总块的原样输出：

```
ℹ tests 31      ℹ pass 31      ℹ fail 0   duration_ms 176.6584
ℹ tests 107     ℹ pass 107     ℹ fail 0   duration_ms 520.1561
ℹ tests 53      ℹ pass 53      ℹ fail 0   duration_ms 340.5819
ℹ tests 75      ℹ pass 75      ℹ fail 0   duration_ms 768.9476
ℹ tests 50      ℹ pass 50      ℹ fail 0   duration_ms 289.159
```

新增 50 条的名字，前面的方括号是它对应的验收条目：

```
[UI29][UI02] the main window is a normal resizable window with an isolated, sandboxed renderer and its own preload
[UI31][UI32] the main window refuses navigation, popups and remote code
[UI07] closing the main window only hides it; quitting still goes through the tray
[UI05] the tray gets an entry that opens the main window, and it disappears in legacy mode
[UI26][UI28] every new IPC channel is guarded before it touches any state
[UI30] the main window preload exposes exactly four methods and two subscriptions
[UI11] the shared preload gains only the one navigation method
[UI31] the page ships a strict CSP and nothing inline or remote
[UI33] the page has one main landmark outside the top bar, and the skip link leads to it
[UI16–UI25] the renderer contains no demo data, no invented measurements and no withheld evidence fields
[UI18–UI20] not-connected engines are stated in the UI, never simulated
[UI25] nothing in the new UI persists behaviour: no storage, no timers of its own
[UI33–UI36] the stylesheets carry focus rings and respect reduced motion
[UI06][UI10] the quick panel keeps its window, its card hook and six actions, and gains the entry
[UI09] the pet window is built exactly as before
[UI12] the legacy reminder defaults are exactly the documented baseline
[UI14][UI15] quiet and hidden still go through the existing scheduler functions
[UI13] the legacy settings window stays as the fallback, behind an unchanged page
[UI21] the index is built from the real evidence registry
[UI22][UI23] no withheld claim, number or limitation reaches the UI payload
[UI22] every record keeps its own review state; source_checked is not turned into clinical approval
[UI21] the index maps the registry fields one to one
[UI21] malformed input yields null so the page can show an explanatory empty state
[UI21] odd records are reduced to safe strings instead of crashing
[UI28] only four channels can be invoked, each bound to exactly one sender
[UI26] the main-window channels reject every sender that is not the main window
[UI26] the navigation channel accepts the Quick Panel only
[UI27] the navigation channel rejects routes outside the allowlist
[UI24] settings coming over IPC are validated before they reach the scheduler
[UI14] the quiet channel takes booleans only
[UI28][UI30] unknown or push-only channels cannot be invoked by anyone
[UI26] a window is identified by object identity; anything unknown is other
[UI27] the route allowlist is exactly today / plan / evidence / settings
[UI27] ids are unique and every route carries a label, a title and a group
[UI27] a missing route falls back to today; an unknown route is rejected, not guessed
[UI27] the visible labels follow the approved prototype, including 节奏 for the plan route
[UI24] the allowlist names exactly the settings the legacy scheduler supports
[UI12] the current defaults pass validation unchanged
[UI12][UI13] every accepted patch produces exactly the same settings as scheduler.updateSettings
[UI24] keys outside the allowlist reject the whole patch instead of being dropped silently
[UI24] values of the wrong type or outside the legacy range are rejected with the key named
[UI24] a patch that is not a plain object is rejected
[UI24] a rejected patch leaves the settings it was mixed with unapplied
[UI17] actual sitting, gaze, drink and sleep are always null, in every phase
[UI18][UI19][UI20] engine status is the constant not-connected state, whatever the scheduler is doing
[UI16] settings and timers mirror the real legacy scheduler state
[UI16] the snapshot is a copy: changing it cannot touch the scheduler state
[UI16] the prompt card copy is the existing bubble text, never a composed candidate
[UI16] a missing remaining time stays null instead of becoming zero
[UI21] the evidence payload is carried through untouched or absent
```

逐文件的条数：`contracts.test.cjs` 18、`ipc-policy.test.cjs` 8、`settings-policy.test.cjs` 7、`snapshot.test.cjs` 7、`evidence-index.test.cjs` 6、`routes.test.cjs` 4。

`test/app/contracts.test.cjs` 是对着源码文本的静态断言（窗口参数、CSP、preload 暴露的方法、没有内联脚本、没有 `innerHTML`、没有存储调用、桌宠窗口的构造参数未变）。其余五个文件测的是纯逻辑模块。Electron 里的实际行为由第 2 节的自检覆盖。

## 2. `npm run selftest`

`electron . --selftest`。退出码 0。`selftest-result.json`：`ok: true`，47 条记录。记录是成对的 `[名称, 细节]`。前 23 条是原有的桌宠自检，一条没动、全部通过；后 24 条是主窗口的。

原有 23 条（最后一次运行的记录。其中 `steps:` 记的是采样时刻待机动画停在精灵图的第几帧，随起跑时机变——回退模式那次是 `0,-225,-225,-450,-450,-675`，同样通过；断言的是每帧都落在 225px 网格上、帧在走）：

```
steps:-225,-225,-450,-450,-675,-675   idle   sheet:sheet8-loop   settings   eye-prompt   voice-font   skip
rest   bedtime   stand-static   quiet   still:sheet6-loop   panel
rows:20 分钟后/已关/已关   side:left gap:8 figure:118x166   hit-area
clickable:15.3% of the window, idle figure 118x166   panel-edge   side:above gap:7.71875 figure:148x99
panel-rest   panel-quiet   ambient   doze/stretch -> idle
```

新增 24 条：

```
app-window        1120x782
app-security
app-nav           mouse+keyboard: Enter, Space, Tab, arrows, Home, End
app-today
app-evidence      records:10
app-plan          eye=30 stand=on bedtime=22:30
app-settings
app-ipc           sender+route+settings allowlists
app-reuse-close
app-tray          打开 VibeHealth → today, 设置 → settings
app-panel-entry   card:236x285
app-fallback      legacy settings window; one window under concurrent opens; rebuilt after a renderer crash
app-audit         today: text 61, controls 7, issues 0
                  plan: text 70, controls 28, issues 0
                  evidence: text 79, controls 16, issues 0
                  settings: text 38, controls 13, issues 0
                  quickPanel: text 15, controls 6, issues 0
```

各段实际断言了什么（都在真实的 Electron 窗口里执行，任何一条不过就整次失败）：

- **app-window**：`openMain('today')` 之后窗口可见；`getLastWebPreferences()` 是 `contextIsolation: true`、`nodeIntegration: false`、`sandbox: true`；可调整大小、不置顶；内容区不小于 920×640；加载期间渲染端没有警告或错误。
- **app-security**：渲染端的 `window.vibeHealth` 只有 `getSnapshot / onNavigate / onSnapshot / setQuiet / updateSettings` 五个键，`window.pet`、`window.require`、`window.process` 都是 `undefined`；页面里的 CSP 与源码一致；内联 `onclick`、内联 `<script>`、`window.open` 都不生效；页面上没有 `style` 属性；只加载 `views.js`、`app.js` 两个脚本；`fetch` 到本机端口被拒；把 `location.href` 指到别的页面，窗口仍停在 `app.html`。同一段还断言控制台收集器收到了上面故意触发的 CSP 拦截，证明它真的在收。
- **app-nav**：四个导航按钮的字是「今日 / 节奏 / 科学依据 / 设置」；逐个点击后，可见视图、`aria-current="page"`、页标题、文档标题、焦点位置（落到页标题）都对；从窗口送入真实的按键：Enter 换页、Tab 在导航间移动、空格换页、方向键 / Home / End 在设置的五个页签间移动并同步 `aria-selected` 与显示的面板。
- **app-today**：今日页写着「电脑活动感知尚未接入生产路径」「实际用眼与久坐状态未知」「基础桌宠提醒」「默认不保存行为历史」「推迟、跳过、关闭不会被记账」「不计算健康分数」「现在没有提醒」和真实的护眼间隔；没有 `02h`、`14m`、演示数据、候选干预、百分比、连续天数、健康总分、排名。
- **app-evidence**：列表的条目顺序等于 `src/health/data/evidence.json` 的记录顺序（10 条）；页面写着「来源已登记不等于医学审核通过」「临床审核待完成」和每条标题；任何一条的 `supports_claim` 都不出现在页面上；点第二条后详情跟着换，`aria-current="true"` 只有一条。
- **app-plan**：五个选项组选中的值与当前设置一致；点「30 分钟」后主进程的设置变成 `eyeIntervalMin: 30`，两处渲染同步；打开「身体活动」后开关 `aria-checked="true"`、参数区展开、说明文字是「已启用 · 每 60 分钟提醒一次」；时间框填 `22:30` 后 `bedtime` 变成 `22:30`；最终设置与预期逐项相等。
- **app-settings**：「开机启动」「提示音」两个开关来回拨，主进程的设置跟着变；拨「安静」后 `runtime.quiet` 为真、桌宠切到 `pose-still`；五个页签里写着「尚未接入生产路径」「临床审核待完成」「不会调用任何模型 API」「默认不保存行为历史」；没有「电脑活动估计」「手动工作时段」「本地行为记录」这类没有真实功能的控件；设置页里能动的只有常规两个开关、安静一个、提醒页签四个和一个时间框。
- **app-ipc**：从渲染端发 `eyeIntervalMin: 4`、未知键 `position`、字符串、`eyeEnabled: 'yes'` 一律被拒，空对象与合法值照常生效，`setQuiet(true)` 回来的快照里姿势是 `still`；桌宠窗口、旧设置窗口、不认识的发送方调用三个主窗口通道全部被拒，理由里点名是哪扇窗口，设置与安静状态不留痕迹；主窗口通道的处理器被直接调用时，非布尔的安静值、未知键 `history` 被拒；`main-window:open` 拒绝桌宠窗口，拒绝 `rhythm / quick / TODAY / ../settings / 1`，接受面板发来的 `plan`。
- **app-reuse-close**：再调 `openMain` 返回同一扇窗口；`close()` 之后窗口没被销毁、不可见，桌宠与面板都在，护眼计时的变化小于 5 秒（没有被动过）；重新打开落到「今日」，再经 `openSettings()` 落到「设置」，期间渲染端收到的导航都在窗口可见时送达。
- **app-tray**：托盘菜单模板里有字的项依次是「先躲起来 / 安静一会儿 / 打开 VibeHealth / 设置 / 退出」；点「打开 VibeHealth」主窗口可见并停在「今日」，点「设置」落到「设置」。自检不建托盘，是直接调菜单项的 `click`（菜单就是用这份模板建的）；真人点托盘图标不在自检之内。
- **app-panel-entry**：面板里「打开 VibeHealth」按钮的字、六个 `data-panel` 动作（`hide / open / quiet / quit / rest / settings`）都在；卡片 236×285，不出窗口；点它之后主窗口可见、停在「今日」，面板收起。
- **app-fallback**：让主窗口加载一个不存在的页面，`openMain` 返回 `null`、不留下主窗口，旧设置窗口被打开；之后连着并发调两次 `openMain`，只建出一扇窗口，`BrowserWindow.getAllWindows()` 里暴露 `window.vibeHealth` 的也只有它；`forcefullyCrashRenderer()` 之后空窗口自己收掉，再打开是一扇新窗口并拿到快照。
- **app-audit**：四个页面加快速面板，逐个在页面里量字号、对比度、可访问名称、点击目标、焦点样式、标题层级、`aria-current`、两个 live region、重复 id、悬空的 `aria-labelledby` / `aria-controls`、landmark。量法见第 4 节。

自检结束前把设置恢复成自检开始时的值。仓库根目录会留下 `preview-app-*.png` 和 `selftest-result.json`，都被 `.gitignore` 忽略。

## 3. `npm run selftest:legacy`

`electron . --selftest --legacy-ui`。退出码 0。`ok: true`，25 条记录：上面那 23 条检查项相同（`steps:` 的取值见第 2 节的说明），加一对：

```
legacy-ui   no main window; tray and panel entries open the legacy settings window
```

断言的是：回退模式下 `openSettings()` 不建主窗口、打开旧设置窗口；托盘菜单里没有「打开 VibeHealth」；旧设置页仍是 `settings.html`，开关数与源码一致，只暴露 `window.pet`、不暴露 `window.vibeHealth`；`openMain` 返回 `null`；面板的「打开 VibeHealth」也落到旧设置窗口。

## 4. 截图取证

```
npm run shot:app
npm run shot:app -- --scale=1 --out=design/vibehealth/phase05/implementation-evidence/scale-100
npm run shot:app -- --scale=1.25 --out=design/vibehealth/phase05/implementation-evidence/scale-125
```

三次都是退出码 0。每组 10 张 PNG 加 `implementation-manifest.json` 与 `measurements.json`，共 12 个文件，三组 36 个。

| 组 | 缩放 | 默认窗口内容区 | 最小窗口内容区 | `implementation-manifest.json` 的 SHA-256 |
|---|---|---|---|---|
| 本机真实缩放 | 150%（系统设置） | 1120×782 | 921×642 | `b388e47fef57f267d7b65e7be8e7a9dda44cc443ef59c506658f06a06b60c2de` |
| 强制缩放 | 100% | 1120×780 | 920×640 | `ef535e082500cea8fd003ebcd320d09ef152dcb54f2f532791835117b9c5ba8a` |
| 强制缩放 | 125% | 1123×782 | 921×641 | `e5c43ee6cb9e3544c3dcb4c8bdad511004ee06b5398d4c9c677c064278f4eaa5` |

- 内容区与请求的 1120×780 / 920×640 差一两个像素，是窗框在分数缩放下的取整；强制 125% 那组还把桌宠窗口量成 302×362。都不是布局问题，但也说明强制缩放不等于真实的系统缩放设置（见 T-013 决策 18）。
- 清单里的 `display.dpi` 是按 96 × 缩放系数折算的（150% → 144，100% → 96，125% → 120），`dpi_source` 字段写明了这一点；Electron 在这台 Windows 上不单独报 DPI。强制缩放的两组里，显示器与工作区的尺寸也是按强制系数折算出来的，不是真实的系统设置。
- 清单记录了 OS、Electron / Chromium / Node 版本、显示器、缩放与 DPI、每张截图的路径、内容区尺寸、图像尺寸、字节数与 SHA-256，以及 16 个源文件的哈希。
- 清单带 `captured_at` 时间戳，重跑会得到新的哈希。
- 每组十张：`app-today / app-plan / app-evidence / app-settings`（默认窗口）、`app-today-min / app-plan-min / app-settings-min`（920×640）、`quick-panel`（面板与桌宠两扇透明窗口按屏幕相对位置叠在底色 #E4E7EC 上的合成图）、`desktop-companion`、`desktop-companion-prompt`（桌宠待机与护眼提醒时的合成图）。
- 种子状态：设置就是现行默认值（清单里 `settings_are_defaults: true`）；运行态定在待机、未安静、未躲起来，护眼计时 20 分钟，睡前提醒记为今晚已处理，免得深夜取证时桌宠正好在提醒。
- 渲染端控制台：三组都是 0 条消息、0 条警告或错误。第 2 节已经证明收集器在收到消息时会记。

取证之后独立核对（只读脚本，重算每个文件的 SHA-256）：30 张 PNG 的哈希与各自清单逐一相符，字节数相符；`measurements.json` 的哈希与清单里 `audit.sha256` 相符；目录里没有清单以外的文件；清单 `sources` 记录的 16 个源文件哈希与当时的工作树相同。

**页面内量法**（`electron/selftest-app.cjs` 的 `auditDom`，在真实窗口里按计算样式量）：

- 字号：每个可见文字节点的 `font-size` 不小于 13px。
- 对比度：文字色叠在有效底色上算 WCAG 对比度，正文要 4.5:1，大字（≥24px，或 ≥18.66px 且加粗）要 3:1；底色沿祖先把半透明层叠起来，遇到渐变时每个色标都算、取最差的一个。
- 可访问名称：每个可见的 `button / input / select / textarea / a[href]` 都有 `aria-label`、`aria-labelledby` 指向的文字、自身文字、关联 `label` 或 `title` 之一。
- 点击目标：不小于 24×24（WCAG 2.5.8；行内文字链接除外）。
- 焦点：第一个可聚焦元素用键盘方式聚焦后，`:focus-visible` 成立，`outline` 是实线。
- 结构：`lang`、恰好一个 `<main>` 且在顶栏之外、「跳到主要内容」的目标是它、一个 `h1`、标题不跳级、`aria-current` 只标当前页、两个 live region 都在、没有重复 id、没有悬空的 `aria-labelledby` / `aria-controls`。

八个别量过的界面（四个页面、三个最小尺寸页、快速面板）在三组里都是 0 条问题。量过的文字与控件数（本机真实缩放那组）：今日 61 / 7，节奏 64 / 23，科学依据 79 / 16，设置 38 / 13，最小尺寸今日 60 / 7、节奏 64 / 23、设置 38 / 13，快速面板 15 / 6。

这是一套脚本近似，不是 axe 或人工审计的替代：它量的是文字对比度、不看图形与非文字对比度，也不检查读屏软件实际播报的内容。

**可复现性。** 用最终代码往临时目录连续取证两次，两次的 10 张彼此逐字节相同；其中 9 张与入库的证据也相同，`app-plan-min.png` 与入库的那张差 6 个像素、各差 1 级，位置固定在右下角「睡前收尾」开关圆钮的边缘上——这个圆弧边缘有两种可能的光栅化结果，哪一次落在哪种取决于重绘时机，不是界面差异。在这之前还有过一个更大的不确定来源：真实的鼠标正停在科学依据页的列表上，第三行带了悬停样式，两次相差约 7.9 万个像素；现在每张截图前脚本会把指针移到窗口左上角的空白处（T-013 决策 17）。所以重新取证时，清单的哈希一定变（时间戳），`app-plan-min.png` 的哈希可能变，其余九张应当不变。

**合成图的已知偏差。** `quick-panel.png` 与两张 `desktop-companion*.png` 是把透明窗口的截图叠在纯色底上的。`capturePage` 取出的「透明」像素 alpha 有残留，叠出来窗口矩形比底色深约 2%（R228→223），所以图上能看到一圈比周围略暗的矩形。这是合成图的产物；真实桌面上是否可见，没有用实体屏幕截图验证过。

## 5. 动工前后的全量哈希比对

动工前对仓库里全部 233 个受跟踪与未忽略文件算了 SHA-256（`all-files-before.sha256`），收尾时逐一比对，结果记在 `PHASE05B-IMPLEMENTATION-HANDOFF.md`。

## 6. 没有运行的

- `scripts/context-probe.cjs --opt-in`：没有运行。Phase 03 的 G35 仍是 BLOCKED，提示词明令不跑。
- 任何真实 Agent / 模型 API 调用、任何联网：没有。主窗口的 CSP 是 `connect-src 'none'`。
- 真人点击托盘图标、真人从托盘退出：实施阶段没有，自检直接调菜单项。验收收尾里由夹具弹出真实托盘菜单并触发，进程都干净退出（第 7 节）；真人用鼠标点托盘图标仍然没有做。
- 读屏软件、Windows 的「减少动画」设置、真实的系统 100% / 200% 缩放、macOS：都没有测。多显示器与真实的 125% 缩放由验收收尾补上了实测（第 7 节）。
- 视觉一致性审查：没有做，`conformance_status` 保持 `pending`。
- 项目记忆检查的全量模式：仍是 T-012 交接第 7 节记的 7 条既有报错，本任务没有新增，也没有去修。焦点模式的结果记在交接记录里。

## 7. 验收收尾（T-014）的运行

日期同为 2026-12-05。对象不变（HEAD `51e3d35` 加工作树改动）；实现文件在这一轮没有改。所有运行都用系统临时目录下的独立 profile，没有读写真实用户的 `state.json`，没有拨「开机启动」。原始输出都在 `design/vibehealth/phase05/acceptance-evidence/`：

| 运行 | 结果 | 文件 |
|---|---|---|
| `npm test` | 退出码 0；31 + 107 + 53 + 75 + 50 = 316 通过，0 失败，0 跳过 | `npm-test.raw.txt`（380 行）、`npm-test.exit`、`npm-test.meta.txt` |
| `npm run selftest` | `ok: true`，47 条记录 | `selftest.raw.txt`、`selftest-result-raw.json`、`selftest.exit`、`selftest.meta.txt` |
| `npm run selftest:legacy` | `ok: true`，25 条记录 | `selftest-legacy.raw.txt`、`selftest-legacy-result.json`、`selftest-legacy.exit`、`selftest-legacy.meta.txt` |
| 主场景（正常启动路径，29 步） | 26 步通过；S24、S27、S28 不成立（`PHASE05B-ACCEPTANCE.md` 第 6 节） | `runs/main/accept-main.result.json`、`.jsonl`、`runs/main.stdout.txt`、`runs/main/screens/` |
| 回退模式 `VIBEHEALTH_LEGACY_UI=1` | 3 步通过 | `runs/legacy/`、`runs/legacy.stdout.txt` |
| 旧形状存档 | 3 步通过 | `runs/old-shape/`、`runs/old-shape.stdout.txt`、种子 `seeds/state-old-shape.json` |
| HEAD 旧版在新版存档上运行 | 2 步通过；30 秒后原样写回 | `runs/head/`、`runs/head.stdout.txt`，写出的文件留在 `seeds/state-written-by-head.json` |
| 新版读旧版写出的文件 | 5 步通过 | `runs/after-head/`、`runs/after-head.stdout.txt` |
| 带着丢失位置的存档重启 | 1 步 | `runs/lost/`、`runs/lost.stdout.txt` |
| 诊断五个，其中两个在旧版上重跑 | `runs/diagnostics/` 下每个一份结果文件、`.stdout.txt` 与 `.exit` | 桌宠窗口尺寸的两个、主窗口跨屏尺寸、副屏坐标一致性、穿透切换跳位（新旧各一） |

夹具与驱动：`tools/accept.cjs`、`tools/run-all.sh`、`tools/export-head-app.sh`，以及四个只读或只触发托盘菜单项的 PowerShell 辅助脚本。原始输出的文件名都不以 `.log` 结尾，因为仓库的 `.gitignore` 忽略所有 `*.log` 与 `selftest-result.json`，那样这些文件就进不了仓库。

收尾时补了两样不改变已有运行的东西：旧版应用（提交 `51e3d35` 的 `electron/`、`src/`、`package.json`）的导出写成了 `tools/export-head-app.sh` 并接进驱动——运行那一轮时是手工导出的，驱动里与运行有关的部分没有改，脚本导出的 67 个文件按 Git 对象编号与 `51e3d35` 逐一核对相同；另外注明 `runs/superseded/` 只留了结果文件，那一遍的截图没有保留。

这一轮自己出过的错，都在定稿前改正并重跑：断言写死了页面里开关的排列顺序；把节奏页当成有两份选项；无障碍树协议里没有 `aria-current` 对应的属性可读（改为按 DOM 属性核对）；两个 API 方法名写错；拖动最初用 `sendInputEvent`，页面收到的 `screenX / screenY` 恒为 0，产品的拖动逻辑用的正是屏幕坐标，改成在页面里派发带真实坐标的事件；面板与人物的距离最初只按人物量，气泡开着时产品让开的是「人物 ∪ 气泡」，断言随之改正。`runs/superseded/` 里留着一遍较早的主场景结果，只用来对照 S24。
