# Phase 05B — 生产 UI 验收矩阵（验收收尾版）

日期：2026-12-05。验收任务：T-014（`work/active/T-014-phase05b-acceptance/`）；被验收对象：T-013 的实现（`work/active/T-013-phase05b-production-ui/`，基线 HEAD `51e3d35afd413d9fc8e2048f8820041d7bd6f66b`，`main`）。逐条对应交付包 `docs/06-ACCEPTANCE.md`（本机副本 `phase05b-package/docs/06-ACCEPTANCE.md`）。

**验收人是谁。** 本轮由实现 T-013 的同一个执行者完成，是「实施者自检」（复核记录 `work/active/T-013-phase05b-production-ui/review.md`，`mode: implementer_self_review`，`actor_modified_subject: true`），不是独立第三方的验收。本轮没有改任何实现文件；发现的问题只记录、不修。

## 1. 结论

**Phase 05B 在功能与兼容性层面具备进入人工签收的条件，但还不具备正式签收条件。** 差的是三样，都不是执行者能替产品负责人做的：

1. **视觉一致性审查（UI42）没有做。** 实际 Electron 截图与批准原型的对照要人来看，`conformance_status` 仍是 `pending`。
2. **不可替代的人工验收没有做。** 桌宠手感、多屏与不同缩放的实际体验、只用键盘与读屏软件走一遍。
3. **产品负责人要对一件事拿主意。** 本轮实测发现：在缩放不同的副屏上，鼠标划过人物时桌宠窗口会跳位（发现 D-1）。这是旧版本就有的问题，不是 Phase 05B 引入的，但它直接影响多屏用户。是随本阶段修，还是记在案上先签收，需要明确答复。

除此之外的 39 条 UI 验收项在本机有实测证据并通过；2 条部分通过（UI09、UI35）；1 条没有测（UI42）。没有回退：`npm test` 316 条全过，旧版本与新版本的 `state.json` 互读在两个方向上都用真实进程跑通了。

**是否允许进入 Phase 04 Companion Agent 的实际开发：不允许（指接入真实适配器、真实 Agent 或改启动路径）。** 依据是仓库里已经记下的门禁，见第 8 节。

## 2. 状态口径

- **PASS**：在本机有实际运行的证据，且通过。
- **PARTIAL**：测了，但有保留——只有部分条件有证据，或者实测发现了需要裁决的问题。
- **BLOCKED**：想测，但被环境或门禁挡住。
- **NOT_RUN**：没有实测。
- 「仅测试证据」：只有自动化测试或契约断言，没有另外的实际操作。适用于本身就是静态性质的条目。

夹具自己的步骤状态里会出现 `FAIL`，意思是「这一步断言不成立」，对应下面第 5 节的发现，不是口径之外的第五种状态。

## 3. 对象与环境

| 项 | 值 |
|---|---|
| 分支 / HEAD | `main` / `51e3d35afd413d9fc8e2048f8820041d7bd6f66b`（动工前与 `origin/main` 一致；本轮结束时仍是它，没有暂存、stash 或新提交） |
| 工作树 | 带着此前多个任务的未提交改动。本轮开始前存了全量快照（`.baseline/phase05b-acceptance-2026-12-05/`，本机，不入库） |
| 系统 | Windows 10.0.26200 x64；系统 Node 24.11.1 / npm 11.6.2 |
| Electron | 45.6.1（Chromium 156.0.8078.129） |
| 显示器 | 两块。主屏 2560×1440 DIP、缩放 150%（144 DPI）、工作区 2560×1392；副屏在主屏左边，1536×864 DIP、缩放 125%、工作区 1536×816。两块屏的缩放不同，正好覆盖混合 DPI 的情形 |
| 用户数据 | 所有运行都用系统临时目录下的独立 profile，没有读写真实用户的 `state.json`（它在本轮前后都不存在）；没有拨「开机启动」 |

实施阶段留下的证据清单 `design/vibehealth/phase05/implementation-evidence/implementation-manifest.json` 本轮核对过：它列的 16 个源文件与 10 张截图，哈希与当前文件逐一相同。清单只记录了主屏；副屏的证据是本轮补的。

## 4. 方法：哪些是实测，哪些是替代

夹具是 `design/vibehealth/phase05/acceptance-evidence/tools/accept.cjs`，由 `tools/run-all.sh` 驱动。它走的是产品的**正常启动路径**（不是 `--selftest` 模式）：建托盘、从磁盘读 `state.json`、建桌宠、建主窗口。产品代码一个字节没改，观察点都放在外面。重跑办法：

```bash
bash design/vibehealth/phase05/acceptance-evidence/tools/run-all.sh main        # 主场景
bash design/vibehealth/phase05/acceptance-evidence/tools/run-all.sh others      # 回退模式、旧形状存档、新旧版本互读、丢失位置重启
bash design/vibehealth/phase05/acceptance-evidence/tools/run-all.sh diagnostics # 五个诊断
```

「新旧版本互读」和旧版上的两个诊断用的是旧版应用：`tools/export-head-app.sh` 把提交 `51e3d35` 上的 `electron/`、`src/`、`package.json`（67 个文件）导出到临时目录，只读仓库、不动工作树，驱动在需要时调用它。这个脚本与驱动里的调用是收尾时补的（运行那一轮时是手工导出的，驱动里与运行有关的部分没有改）；脚本导出的 67 个文件已按 Git 对象编号与 `51e3d35` 逐一核对。

| 操作 | 怎么做的 | 与真人的差别 |
|---|---|---|
| 托盘菜单 | 真的弹出托盘菜单，由 UI Automation 在菜单窗口里按文字找到那一项并 Invoke | 系统级的「右键点托盘图标」没有模拟。Electron 只有在进程拿到前台权限时才弹菜单；弹不出时退回调用菜单项上产品挂的处理函数，每一步实际走的路径都记在结果里 |
| 页面点击、键入 | 把鼠标与按键事件送进窗口（`sendInputEvent`） | 不经过系统鼠标键盘 |
| 拖动桌宠 | 在页面里派发带真实屏幕坐标的鼠标事件，走产品的完整拖动链路（页面 → IPC → 主进程移动窗口 → 落盘） | 系统鼠标本身不动 |
| 鼠标穿透 | 替换 Electron 的光标位置查询，产品自己的命中轮询照常跑；窗口样式位与命中结果用系统 API 只读查询 | 光标位置由夹具提供，但按真实鼠标的路径取值（先量窗口实际物理位置，再用 Electron 自己的换算得到产品会看到的光标位置） |
| 减少动画 | Chromium 的媒体特性模拟 | 没有改系统的「减少动画」设置 |

没有做的事：没有移动用户的鼠标、没有点桌面、没有用原型截图代替 Electron 截图、没有用源码存在代替功能实测（本身是静态性质的条目除外，表里注明）。

## 5. 本轮做了什么

| 运行 | 结果 | 原始输出 |
|---|---|---|
| `npm test` | 退出码 0，316 通过（31 + 107 + 53 + 75 + 50），0 失败 0 跳过 | `acceptance-evidence/npm-test.raw.txt`（380 行）、`npm-test.exit`、`npm-test.meta.txt` |
| `npm run selftest` / `selftest:legacy` | `ok: true`，47 条 / 25 条 | `acceptance-evidence/selftest.raw.txt`、`selftest-result-raw.json`、`selftest-legacy.raw.txt`、`selftest-legacy-result.json`，各带 `.exit` 与 `.meta.txt` |
| 主场景（29 步） | 26 步通过；S24、S27、S28 不成立，见第 6 节。6 次托盘菜单全部走原生弹出 | `runs/main/accept-main.result.json`、`runs/main.stdout.txt`、`runs/main/screens/` |
| 回退模式 | 3 步通过（托盘没有「打开 VibeHealth」，入口都落到旧设置窗口） | `runs/legacy/` |
| 旧形状存档 | 3 步通过 | `runs/old-shape/` |
| 新旧版本互读 | 旧版在新版存档上启动并原样写回；新版读旧版写出的文件 | `runs/head/`、`runs/after-head/`、`seeds/state-written-by-head.json` |
| 丢失位置重启 | 1 步 | `runs/lost/` |
| 五个诊断（其中两个在旧版上重跑） | 见第 6 节 | `runs/diagnostics/` |

`runs/superseded/` 里留了一遍较早的主场景结果，只用来对照 S24（见发现 D-6）。那一遍的截图没有保留，结果文件里列出的 `screens/…` 不存在；对照只需要结果文件里的数字。

## 6. 发现

「存量」的意思是：相关代码相对 HEAD 没有改动（`electron/main.cjs` 的改动块没有碰到 `clampPos`、`showPet`、`hidePet`、`placePet` 与穿透切换），其中 D-1、D-3 另外在旧版上跑出了逐行相同的结果。

### D-1（存量，影响大）：缩放不同的副屏上，鼠标划过人物时桌宠窗口会跳位

- **现象。** 在 125% 的副屏上，桌宠窗口从「穿透」切到「接住点击」时，实际位置从 (−1148, 285) 变成 (−1378, 342)，尺寸从 388×462 变成 466×554（物理像素），也就是向左下跳约 230 像素、放大两成；切回穿透时又跳回去。Electron 自己报的窗口坐标全程不变。
- **证据。** `runs/diagnostics/pass-through-toggle-jump/`（当前工程）与 `runs/diagnostics/head-pass-through-toggle-jump/`（HEAD 旧版），两份逐行相同；主场景 S27。
- **为什么以前没发现。** 主屏的缩放与窗口建成时相同，不跳。单屏或两块同缩放屏的用户不受影响。
- **影响。** 多屏且缩放不同的用户，在副屏上几乎没法正常点或拖桌宠。产品自己的命中判定在它自己的坐标系里是对的（`runs/diagnostics/secondary-display-coordinates/`），问题出在窗口的实际位置与坐标系不一致。
- **根因未查。** 现象指向窗口去掉分层样式时被按建成时的缩放重新摆放；这是 Electron / Windows 层面的行为，产品代码没有处理 DPI 变化。没有用真实鼠标确认过。
- **建议。** 请产品负责人用真实鼠标在副屏上划过桌宠确认一次，再决定是随本阶段修还是另开任务。

### D-2（存量，影响中）：桌宠能被拖到完全看不见的地方，托盘找不回来

- **现象。** 抓住人物头部那一侧，把光标拖到副屏右下角（任务栏上方的最后一行）再松手，人物整体落在副屏底边以下——那里被两块屏的范围包着，却没有屏幕。人物没被任务栏挡住的部分只剩 23.4%。松手后这个位置存进了 `state.json`；托盘「先躲起来」再「出来一下」，窗口还停在原处。
- **证据。** 主场景 S28（`runs/main/`，观察 `O-dead-zone`，示意图 `runs/main/screens/accept-multi-display-map.svg`——它是几何图，不是截图）；重启验证 `runs/lost/`。
- **重启为什么这次回来了。** 带着那个位置重启后，人物有 79.1% 回到屏幕上，但原因是存档里的宽高（438×497，D-3 漂移出来的尺寸）与窗口对不上，被当成旧版存档换算了位置。这是偶然结果，不是找回机制；存档宽高正好是 300×360 时不会换算。
- **光标位置是真实鼠标能到的。** 两处探测点 (6, 924) 与 (−4, 860) 都在显示器范围内。
- **建议。** 需要一个找回手段（例如设置页里的「把桌宠放回屏幕」），或在夹取位置时按实际显示器范围而不是外接框来限制。

### D-3（存量，影响小）：拖动之后桌宠窗口的尺寸会漂移，并随位置落盘

- **现象。** 窗口建成时是 `resizable: false` 的 300×360。拖一次之后变成 308×372，跨屏往返后到 330×384（DIP）。多出来的是透明区域，界面上看不出来；人物本身的大小不变。
- **证据。** `runs/diagnostics/pet-size-stages/`、`pet-size-trigger/`（只挪窗口、拍一下、按下松开都不变；多步拖动才变）；`head-pet-size-trigger/` 在旧版上结果相同。主场景 S23。
- **影响。** 下次启动时产品会因为「存档里的宽高和窗口对不上」把位置换算几个像素（旧形状存档那一轮 O02 用的就是这条规则）。

### D-4（新主窗口，影响中，待确认）：主窗口在两块缩放不同的屏幕之间往返后尺寸不保持

- **现象。** 像用户那样一小步一小步拖过去：内容区 1120×780 → 副屏上 957×667 → 拖回主屏后 1186×841，往返一次放大约四分之一。一步跳过去则会缩成 932×648。
- **证据。** 主场景 S26（观察 `O-main-window-size-drift`）；`runs/diagnostics/main-window-size/`。
- **保留。** 产品代码不处理 DPI 变化，现象与 D-1 同源。夹具用连续的 `setPosition` 模拟拖动，没有用真实鼠标试过；需要确认真人拖动是否同样如此。
- **可用性。** 窗口仍然完整落在副屏上，标题栏在屏幕内，按副屏的缩放重新渲染（截图 `runs/main/screens/accept-today-secondary-display.png`，1197×834 像素）。副屏上窗口比默认窄时自动换成单栏。

### D-5（设计观察，影响小）：默认窗口高度在 1080p @125% 的屏幕上放不下工作区

主窗口默认内容区 780 加标题栏 39，需要 819；这类屏幕的工作区只有 816 高。本轮因为 D-4 窗口到了副屏反而变小，没有露出问题；在缩放正常的路径下底部会有 3 像素被任务栏挡住。

### D-6（夹具时序，信息）：面板与人物的距离在人物换姿态的瞬间量到 25 像素

S24 在人物从 `pose-idle` 切到 `pose-doze` 的瞬间量到卡片离人物 25 像素，而不是 8 像素；较早一遍同一位置量到的是 8 像素（`runs/superseded/`），S17 在有气泡与没有气泡两种状态下量到的也都是 8 像素。判断是夹具读到的画面与产品摆位用的不是同一姿态，不计为产品缺陷，但面板与人物的观感距离本来就属于人工验收。

### 观察（不是缺陷）

- 旧存档里档位以外的值（护眼 120 分钟）：今日页照实显示「每 120 分钟」，节奏页把它补画成一个选中的选项，值不改（`runs/old-shape/`，O03）。
- 托盘图标在任务栏与溢出区里按名称用 UI Automation 查不到；托盘确实建了（进程里有 `Electron_NotifyIconHostWindow`，菜单能弹出）。这是 Windows 对新图标的表现。

## 7. UI01–UI42

| ID | 验收项 | 状态 | 证据 |
|---|---|---|---|
| UI01 | 视觉基线绑定 | PASS | 没有变化。T-013 `task.yaml` 的 `approved_baseline_subject` 是 `sha256:f611af097dbe6ae83b6b71d1b3b8d20203ab0476556604f0de4377207f16b7f0`；批准事实见 `BASELINE-DECISION.md` |
| UI02 | 主窗口创建 | PASS | 主场景 S04：从托盘打开，落在工作区内，内容区 1120×780，缩到最小不小于 920×640，可调整大小，不置顶。多屏下的尺寸问题见 D-4 |
| UI03 | 导航 | PASS | S08：鼠标点进四个页面，`document.title` 与 `aria-current` 逐页核对；S11：用键盘拨开关、键入时间。导航按钮的按键操作在自检 `app-nav` 里（本轮重跑通过）。真人只用键盘走一遍没有做 |
| UI04 | 主窗口复用 | PASS，仅测试证据 | 自检 `app-reuse-close`、`app-fallback`（本轮重跑通过）。本轮夹具没有单独断言主窗口数量 |
| UI05 | 托盘入口 | PASS | 主场景 6 次托盘菜单全部是原生弹出 + UI Automation 触发：「打开 VibeHealth」落在今日页（S03），「设置」让隐藏的主窗口回到设置页（S16）。回退模式里托盘没有这一项，走旧设置窗口（`runs/legacy/`）。系统级的右键点托盘图标没有模拟 |
| UI06 | Quick Panel 入口 | PASS | S18、S25：面板上的入口用鼠标点击，主窗口落在今日 / 设置页，面板收起；回退模式下落到旧设置窗口 |
| UI07 | 主窗口关闭 | PASS | S15：关闭后窗口只是不可见、没有被销毁，桌宠还在，3 秒里计时走了 3026 毫秒，存档里 `hidden` 仍为假 |
| UI08 | 明确退出 | PASS | 本轮六次运行都以托盘「退出」结束，进程退出码都是 0，没有残留的 electron 进程。`runs/head/`、`runs/after-head/` 两遍明确记为回退路径（直接调用菜单项的处理函数）；其余几遍进程在原生菜单项被触发的同时就结束了，来不及写下那一行记录 |
| UI09 | 桌宠保留 | **PARTIAL** | 「无回归」成立：`src/pet.*`、`src/sprite.js`、`src/poses/`、`electron/figure.cjs` 相对 HEAD 没有改动；桌宠自检 23 条原样通过；主屏上实测拖动到位（S23，偏移 −80/−60 误差 0），穿透在系统层面核对过（S22：光标在透明处时窗口带 `WS_EX_TRANSPARENT` 且系统命中测试不命中，在人物身上时接得住；窗口置顶）。保留：实测发现三处存量问题 D-1、D-2、D-3，其中 D-1 直接影响多屏用户 |
| UI10 | Quick Panel 定位 | PASS | S17：没有气泡时卡片离人物可见轮廓 8 像素（产品的 `PANEL_GAP`），离窗口矩形 125 像素以上——贴的是轮廓，不是窗口矩形；气泡开着时让开的是「人物 ∪ 气泡」，同样是 8 像素；都不遮挡。人物与面板的观感距离留给人工，另见 D-6 |
| UI11 | 角色资产 | PASS | `git diff 51e3d35 -- src/poses src/sprite.js src/pet.js src/pet.html src/pet.css` 为空；实际截图里仍是原立绘 |
| UI12 | 旧提醒默认值 | PASS | `src/scheduler.cjs` 相对 HEAD 没有改动；契约测试「[UI12] the legacy reminder defaults are exactly the documented baseline」（本轮重跑通过） |
| UI13 | 旧用户设置 | PASS | 旧形状存档一轮：越界、类型不对、缺键、未知键、坏阶段按既有规则清洗后加载（999→120、2→5、`"7"`→7、`"9:30"`→`23:00`、`1`→true），文件形状不变；420×700 时代的坐标换算到新窗口并连宽高存回。新旧版本互读两个方向都通过 |
| UI14 | Quiet 语义 | PASS | S19：面板「安静一会儿」后 `runtime.quiet` 落盘、桌宠切到 `pose-still`、托盘换成「结束安静」；S20：托盘「结束安静」后解除并落盘。`src/scheduler.cjs` 未改 |
| UI15 | Hidden 语义 | PASS | S21：面板「先躲起来」后桌宠隐藏、落盘、托盘换成「出来一下」；托盘「出来一下」后回来并落盘；S29：托盘单击的处理函数让躲起来的桌宠回到桌面 |
| UI16 | 今日数据 | PASS | S05–S07：今日、节奏、设置三处显示的都是磁盘上那份存档里的值（45 / 30 / 10 / 90 / 90 / 22:15），不是默认值；倒计时标着「提醒计时」 |
| UI17 | 久坐 / 用眼 | PASS | S06：快照里 `actual_*` 全为 null；页面写着「实际用眼与久坐状态未知」 |
| UI18 | Context 未接入 | PASS | S06：快照 `context: NOT_CONNECTED / UNKNOWN`；页面显示「尚未接入」「未知」 |
| UI19 | Health 未接入 | PASS | S06：快照 `health: NOT_INTEGRATED`；页面「现在没有提醒」，卡片标着「桌宠提醒计时」「不是健康测量」 |
| UI20 | Companion 未实现 | PASS | S06：快照 `companion: NOT_IMPLEMENTED`；今日页的 Companion 卡片是静态文案，没有聊天、模型或运行状态；设置页「模型与记忆」写着「当前版本没有模型对话、AI 记忆或长期偏好」，标签「未接入」 |
| UI21 | Evidence 列表 | PASS，仅测试与自检证据 | 自检 `app-evidence records:10`（顺序等于 `evidence.json`，本轮重跑通过）；`test/app/evidence-index.test.cjs` 六条。本轮夹具只留了页面截图，没有把页面条目与 `evidence.json` 逐条对 |
| UI22 | 医学审核状态 | PASS | 截图 `runs/main/screens/accept-evidence.png`：页面标着「临床审核待完成」，并写明「来源已登记不等于医学审核通过」；详情里「来源核查：来源已核查」与「临床审核待完成」并列；快照 `clinicalReview: clinical_review_pending` |
| UI23 | 医学数值 | PASS | 测试「[UI22][UI23] no withheld claim, number or limitation reaches the UI payload」（本轮重跑通过）；截图里每一条只有来源元数据，没有结论或数字 |
| UI24 | 设置写入 | PASS | S09：点「30 分钟」后存档立刻只改这一个键，文件形状不变；S10、S11 同样；`test/app/settings-policy.test.cjs` 七条 |
| UI25 | 行为历史 | PASS | 每次写入后存档顶层仍只有 `settings` 与 `runtime`；应用页面没有向 Local Storage 写任何键，没有 IndexedDB；用户数据目录里应用自己写的只有 `state.json` |
| UI26 | IPC sender 校验 | PASS，仅测试与自检证据 | `test/app/ipc-policy.test.cjs` 八条；自检 `app-ipc`（本轮重跑通过）。本轮读过 `app/ipc-policy.cjs`：四个可调用通道各绑定一个发送方，对不上的都算 `other` |
| UI27 | Route allowlist | PASS，仅测试证据 | `test/app/routes.test.cjs` 四条；本轮实际打开的只有四个页面 |
| UI28 | Action allowlist | PASS，仅测试与自检证据 | 测试「only four channels can be invoked, each bound to exactly one sender」；渲染端没有传任意动作的通道 |
| UI29 | Context isolation | PASS | 自检 `app-window` 读取实际的 `webPreferences`（本轮重跑通过）；本轮读过主窗口的创建代码：`contextIsolation: true`、`nodeIntegration: false`、`sandbox: true` |
| UI30 | 最小 preload | PASS | 本轮读过 `electron/app-preload.cjs`：只暴露取快照、订阅快照、订阅导航、改设置、切安静五个方法；契约测试断言恰好这些 |
| UI31 | CSP | PASS | S14：整轮 21 个请求全部来自应用目录（脚本、样式、本地字体、精灵图），没有远程请求；页面的 CSP 是 `default-src 'none'; … connect-src 'none' …`；契约测试断言内联脚本与远程代码被拦 |
| UI32 | DOM 安全 | PASS，仅测试证据 | 契约测试断言页面脚本里没有 `innerHTML / insertAdjacentHTML / document.write`。这条本身是静态性质 |
| UI33 | 键盘导航 | PASS | S11：只用按键——空格拨开关（关、再开），键入 `1030` 后时间落盘为 10:30；S08 的鼠标导航；自检 `app-nav` 的方向键、Home、End。保留：真人只用键盘走完四个页面没有做 |
| UI34 | 可访问名称 | PASS | S13：Chromium 的无障碍树里，节奏页 4 个、设置页 4 个开关都有名称，没有无名控件，`main` 与 `navigation` 地标各一，一级标题各一个；S10、S11 读到开关的 `aria-checked` 随操作变化 |
| UI35 | Reduced Motion | **PARTIAL** | S12：模拟 `prefers-reduced-motion` 后开关的过渡从 `transform 0.18s` 变成 `none`，撤销后恢复。保留：没有在系统里打开「减少动画」后看一遍 |
| UI36 | 对比度 | PASS | 本轮独立计算 `app/app.css` 里的 21 组前景 / 背景令牌：正文 11.67:1 与 10.53:1，次要文字 4.86–5.39:1，各种标签小字 4.92–5.5:1，深色卡片上的文字 4.83–7.42:1，都达到 AA；金色（2.92:1）与警示色（约 3.2:1）在样式表里没有被用作文字颜色。保留：含透明度的组合没有逐一计算，不是 axe 或人工审计；实施阶段的逐段文字测量另有记录 |
| UI37 | 最小窗口 | PASS | S04：最小尺寸被强制执行（缩不破 920×640）；实施证据里 920×640 的三张截图本轮看了设置页那张：单栏，页签与开关完整，没有横向裁切 |
| UI38 | 高 DPI | PASS | 150% 与 125% 都是本机真实的系统缩放：主屏 1680×1170 像素的截图（1120×780 × 1.5），副屏 1197×834 像素（× 1.25）。100% 只有实施阶段的强制缩放对照，不是真实的 100% 显示器；200% 与 macOS 没有测。跨屏移动时的尺寸问题见 D-4 |
| UI39 | 自动化回归 | PASS | `npm test` 退出码 0，316 通过、0 失败、0 跳过；原始输出在 `acceptance-evidence/npm-test.raw.txt` |
| UI40 | Electron 自检 | PASS | `npm run selftest`：`ok: true`，47 条；`npm run selftest:legacy`：`ok: true`，25 条；结果文件在 `acceptance-evidence/` |
| UI41 | 实际渲染证据 | PASS | 实施证据的清单与哈希本轮核对一致（只记了主屏）；本轮新增 `acceptance-evidence/`：主屏与副屏的 Electron 实际截图、每张的尺寸与 SHA-256、每一步的原始结果、种子文件 |
| UI42 | 视觉一致性审查 | **NOT_RUN** | 没有人审过。`conformance_status` 保持 `pending`。本轮的 `review.md` 是实施者对功能验收的自检，不是视觉一致性审查 |

合计：PASS 39（其中 UI04、UI21、UI26、UI27、UI28、UI32 只有测试或自检证据），PARTIAL 2（UI09、UI35），NOT_RUN 1（UI42），BLOCKED 0。

## 8. G51–G58（交付包的工程门禁）

| Gate | 状态 | 证据 |
|---|---|---|
| G51 Baseline approval | PASS | 没有变化：`BASELINE-DECISION.md` 与 T-012 的决策记录。包里写「T-009」，本机是 T-012（T-013 决策 3） |
| G52 Desktop shell | PASS | 真实托盘菜单、主窗口、四个页面、快速面板入口都有实际运行的证据（本轮补上了实施阶段缺的托盘与退出） |
| G53 Compatibility | PASS | `src/scheduler.cjs` 未改；旧形状存档、新旧版本互读、quiet / hidden 的实际操作都通过；`test:legacy` 31 条不回退 |
| G54 Data & medical boundary | PASS | 测试、运行时快照与截图三方一致：没有假数据，没有未经审核的数字，没有伪造的 Agent |
| G55 Security & accessibility | **PARTIAL** | 自动化部分通过：IPC、preload、CSP、键盘、名称、无障碍树、对比度（UI26–UI36）。没有做：读屏软件、真人只用键盘走查、系统级的减少动画 |
| G56 Regression | PASS | `npm test` 原始输出，316 通过，退出码 0 |
| G57 Platform visual evidence | **PARTIAL** | 本机 Windows、Electron 45.6.1，150% 与 125% 两块屏的真实运行截图都有。多屏实测做了，并发现了 D-1、D-2、D-3、D-4；真人用真实鼠标的多屏体验没有做。真实的 100% / 200% 显示器与 macOS 没有测 |
| G58 Handoff & scope | PASS | 实施报告、交接、本文件、测试日志都已按本轮结果更新；任务记录 `work/active/T-013-phase05b-production-ui/`（包里写的是 T-010） |

### T-012 列的进入门禁 G51–G65

`IMPLEMENTATION-GATES.md` 里另有一套同名的 G51–G65，是 Phase 05B **动工之前**的进入条件。本轮没有复核它们的现状，也没有改那份文件。Phase 05B 之后可以直接看出来的只有两条：G60（安全加固在先）对新主窗口已经做了——CSP、拒绝导航与弹窗、按窗口拆分 preload；G63（工作边界）已写进 T-013 的任务记录。其余各条按那份文件的记录仍未满足。

## 9. 未解决问题与回滚

### 没有解决、需要人来做或拿主意的

| 项 | 状态 | 缺什么 |
|---|---|---|
| UI42 视觉一致性审查 | NOT_RUN | 产品负责人对照批准原型与实际 Electron 截图；要下结论需要一份独立复核记录，绑定 `sha256:f611af09…` 与 `sha256:b388e47f…` |
| G55 的人工部分 | NOT_RUN | 读屏软件走一遍；只用键盘走完四个页面 |
| UI35 的系统级验证 | NOT_RUN | 在系统里打开「减少动画」后看一遍 |
| G57 的人工部分 | NOT_RUN | 真实鼠标下的多屏、不同缩放、窗口失焦 / 隐藏 / 恢复 |
| D-1 副屏跳位 | 待裁决 | 真实鼠标确认；决定随本阶段修还是另开任务 |
| D-2、D-3 | 待裁决 | 都是存量：D-3 在旧版上实测相同；D-2 的相关代码相对 HEAD 没有改动，但没有在旧版上跑。是否修、排在哪，由产品负责人定 |
| D-4、D-5 | 待裁决 | 都出在新的主窗口上：D-4 是平台层面的行为，待真实鼠标确认；D-5 是设计观察。是否修、排在哪，由产品负责人定 |
| 本轮是实施者自检 | 事实 | 如果正式签收要求独立复核，需要另找一位复核人；本轮的所有原始输出都在 `acceptance-evidence/` 里，可以直接重跑核对 |

BLOCKED：无。本轮没有被挡住的验收项。上游的 G35 照旧 BLOCKED，本轮没有去碰它，也没有运行 `scripts/context-probe.cjs --opt-in`。

### 回滚

- **本轮自己的改动**：只增加了东西——`design/vibehealth/phase05/acceptance-evidence/`、`work/active/T-014-phase05b-acceptance/`、`work/active/T-013-phase05b-production-ui/review.md`；另外改了 `docs/vibehealth/phase05/` 下五份文档里的段落（验收矩阵、实施报告、测试日志、交接记录、README）和 T-013 `task.yaml` 的备注、`evidence_refs`、`review_ref` / `review_current`。撤销就是删掉新增的、把改过的段落改回去，再把 `project/state.yaml` 的 `active_task` 改回 `T-013-phase05b-production-ui`。
- **产品的回滚方案**（实施报告第 7 节）本轮验证过，仍然成立：
  1. 最轻的一步：设 `VIBEHEALTH_LEGACY_UI=1` 再启动。本轮在回退模式里实际跑过，托盘没有「打开 VibeHealth」，两个入口都落到旧设置窗口。
  2. 回退代码到 HEAD：旧版读到新版写出的 `state.json` 没有问题——本轮让旧版在新版存档上启动、运行 30 秒后原样写回，设置逐项相同；新版再读旧版写出的文件，设置一致，计时从存档里的剩余时间接着走。
  3. 回退不会解决 D-1、D-2、D-3：D-1、D-3 在旧版上实测相同，D-2 的相关代码相对 HEAD 没有改动。
- 回退时不要用 `git reset --hard`、`git checkout -- .`、`git stash`、`git clean`，工作树里有别的任务的未提交改动。

## 10. 是否允许进入 Phase 04 Companion Agent 实际开发

**不允许**，指的是接入真实适配器、真实 Agent / 模型，或者改动正常启动路径。依据都是仓库里已经记下的事实：

- `work/active/T-010-companion-agent/task.yaml`：Companion V1.0 的核心已在 `src/companion/` 实现，但只接了合成适配器；任务状态是 `awaiting-human-review`；记录里写明「Phase 05 进入条件还缺三样，都要产品负责人或真人操作：改启动路径的授权、G35 的锁屏 / 休眠证据、接入真实候选的授权」。
- Phase 03 的 G31–G37 没有被签收，其中 G35 的实机证据是 BLOCKED。
- `IMPLEMENTATION-GATES.md` 的实施顺序：第一步（真实呈现层，只接手动入口）之前要满足 G51–G54、G56、G65，其中 G65（真实窗口上「已显示」对应哪个事件）未做；第二步之后才轮到加载真实内容。
- Phase 05B 自身也还在等人工签收（第 1 节）。

**现在就可以做、而且不需要新授权的**：

- 产品负责人审阅并签收 T-010（`docs/vibehealth/phase04/`）与 Phase 05B。
- G65 的实测：在真实窗口上量「已显示」对应哪个事件。它只测量，不改启动路径。
- 继续用合成数据做呈现层的原型与测试，不碰启动入口。

要进入实际接入，需要产品负责人明确给出三样：改启动路径的授权、接入真实候选的授权，以及 G35 在目标系统上的锁屏 / 休眠实机证据。
