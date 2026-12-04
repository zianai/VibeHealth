# VibeHealth · 架构基线审计（BASELINE-AUDIT）

| 项 | 内容 |
|---|---|
| 审计对象 | eye-care-sprite（远程 `origin` = `https://github.com/zianai/eye-care-sprite.git`，与交付包所指源仓库一致） |
| 分支 / 提交 | `zianai/VibeHealth` @ `581e074`「初始快照：护眼精灵桌宠（2026-11-19 至 2026-12-02）」；`main` 与 `origin/main` 同为 `581e074` |
| 工作树 | `C:\Users\loctek\orca\workspaces\护眼精灵桌宠\VibeHealth`（git worktree）。审计开始时干净：无未提交修改、无未跟踪文件、stash 为空 |
| 审计日期 | 2026-12-04 |
| 审计者 | Claude Code（agent），**只读**。本文件是它的一次性观察，不是独立审核结论 |
| 方式 | 逐文件通读全部 39 个受控文本文件（清单见附录 B）；`npm test` 实跑；对 `src/scheduler.cjs` 做内存探针（只调用纯函数，不写文件）；运行项目记忆校验器 |
| 没有做的 | 没有启动应用，没有运行 `npm run selftest` / `npm run shot`；没有安装或升级任何依赖；没有读取用户数据（`state.json`、截图）；没有联网；没有实测 macOS；没有做任何医学核验 |
| 结果一句话 | 原型是一个完成度不错的 **Windows 单平台陪伴式提醒器**：界面外壳值得原样保留；健康语义（估计、完成、未知、锁屏、记录、依据）几乎全部待建。交付包对代码的观察全部属实，但只覆盖了 6 个文件 |

## 0. 怎么读这份审计

每条结论带一个证据标注：

- 【实证】读代码并且有测试或探针直接证实，或本次实跑得到的结果。
- 【推断】由代码阅读得出，逻辑上成立，但没有在真实桌面上复现（本次不能动真实光标和窗口）。
- 【未核验】需要真实环境、外部信息或本人才能确认，本次没有条件。

行号均指 `581e074` 的文件。代码一改行号就会漂移，函数名比行号更耐用，两者都给。

本审计发现的问题一律记为**待办**（§7），本次没有修改任何业务代码。

## 1. 仓库与环境

### 1.1 交付包来源

| 文件 | sha256 |
|---|---|
| `VibeHealth-Phase01-Product-Definition.zip`（16912 字节） | `8f2087d7b0b23c19db1e024298fdc8f8a5f4d501bc3e5504634d2b0954de1b53` |
| `vibehealth-phase01/README.md` | `bf75c8bd47c60b90ef4cdfe82f7cffed92f18909016d81052fffd710fd8b2aa0` |
| `vibehealth-phase01/01-PRD.md` | `8a25a5e9f287383cb52272509e34ef6182a67d7b5a4c7297b665bb023eade0b6` |
| `vibehealth-phase01/02-Acceptance.md` | `0b405d0ce0623cc5bc383a384739008eaf22122817332611d0769b28700718e0` |
| `vibehealth-phase01/03-Codex-Prompt.md` | `ca2e0414d389568cc1187471c41d9e7823d38cd7b1833ad4cb46065e5b23c2ef` |

交付包日期 2026-12-03，自述「设计候选基线」「依据只读获取的 README、package.json、electron/main.cjs（前部）、electron/preload.cjs、src/scheduler.cjs、test/scheduler.test.cjs 制作，非完整仓库审计。未运行测试、未改动仓库、未实施正式医学审核」。原件在仓库之外，没有随仓库存档。

交付包反复引用的 Phase 00 调研不在包里；它由产品负责人在 2026-12-04 另行提供，已落入 `docs/vibehealth/phase00/MEDICAL-EVIDENCE-RESEARCH.md`。本审计不涉及它的医学内容。

### 1.2 环境【实证】

| 项 | 观察结果 |
|---|---|
| 受控文件 | 57 个：39 个文本 + 18 个二进制（立绘、精灵图、字体、图标） |
| 代码量 | 约 4900 行；`electron/main.cjs` 1132 行、`src/scheduler.cjs` 523 行，两者占一半 |
| Node / npm | v24.13.0 / 11.17.0（README 要求 Node 18 以上） |
| Python | 3.14.2（本次只用来跑项目记忆校验器） |
| 依赖 | 只有开发依赖 `electron@37.10.3` 及其传递依赖；没有运行时依赖；lockfileVersion 3 |
| Electron 二进制 | **本 worktree 没有安装**：`node_modules/electron/` 下没有 `dist/` 和 `path.txt`。因此 `npm start`、`npm run selftest`、`npm run shot` 在这里跑不了；`npm test` 不需要它。按约束没有去安装 |
| CI / 打包 / 签名 | 都没有。仓库里没有 `.github/`，没有 electron-builder 之类的配置 |
| 测试 | `npm test` = `node --test` 跑三个文件，纯 Node，本次 31/31 通过（§11） |
| 项目记忆 | schema 3 / protocol 3.0。校验器 `--full` **在本次改动之前就报 2 个既有错误**（见 §7 MEM-01） |
| 其他 worktree | 主检出在 `F:/projects/护眼精灵桌宠`（`main`），与本 worktree 同一提交 |

## 2. 现有架构

### 2.1 模块地图

| 文件 | 行数 | 职责 | 备注 |
|---|---|---|---|
| `electron/main.cjs` | 1132 | 应用入口，兼管一切：状态持有、时钟、存储、三扇窗口、托盘、逐像素命中、面板摆位、IPC、自测与截图 | 生产逻辑约 580 行，自测与截图约 550 行，混在同一个文件里 |
| `electron/preload.cjs` | 25 | `contextBridge` 暴露 17 个方法 | 三扇窗口共用同一份全量 API |
| `electron/figure.cjs` | 126 | 纯计算：轮廓掩膜、点击命中、面板摆位 | 不依赖 Electron；13 条单测 |
| `electron/icon.cjs` | 219 | 程序化生成托盘图标 | 含一个已不再引用的旧圆脸版本（留作回退） |
| `src/scheduler.cjs` | 523 | 纯函数 reducer：设置、相位、计时、动作处置、文案、视图模型 | 不依赖 Electron；信号、估计、调度、展示揉在一起 |
| `src/sprite.js` | 34 | 姿态表与精灵图标记 | 主进程与渲染端共用 |
| `src/pet.html/js/css` | 20 / 248 / 290 | 桌宠渲染：姿态、拖动、点击、气泡、可选提示音 | 视觉外壳 |
| `src/panel.html/js/css` | 33 / 68 / 159 | 右键面板：三行倒计时 + 五个动作 | 每 1 秒轮询一次状态 |
| `src/settings.html/js/css` | 103 / 70 / 212 | 设置页 | 参数只有固定档位 |
| `src/preview.html/js/css` | 30 / 20 / 82 | 开发预览页（`npm run shot`） | 不在运行路径 |
| `src/fonts/`、`src/poses/`、`assets/` | — | 字体子集与许可、立绘与精灵图、图标 | 见 §10 |
| `test/*.cjs` | 216 / 197 / 34 | 31 条单测 | 纯 Node |
| `tools/*` | 81 / 738 / 38 / 30 | 字体子集工具、精灵图生成工具、两个对比图脚本 | 开发工具，不在运行路径 |
| `project/state.yaml`、`work/active/T-001…T-005` | — | 项目记忆 | T-002–T-005 状态均为 `awaiting-human-review` |

### 2.2 运行时结构【实证】

```text
主进程 electron/main.cjs
  state = { settings, runtime }        唯一状态源；只由 scheduler.cjs 的纯函数更新（每次 structuredClone）
  ├─ startClock   每 1 秒：dt = Date.now() 差值 → scheduler.tick(state, now, dt)
  │               每 30 秒：有变化就 save() → <userData>/state.json
  ├─ petWin       300×360 透明置顶，showInactive，逐像素点击穿透      ← preload → src/pet.js
  ├─ panelWin     260×334 透明，贴着人物轮廓摆放                      ← preload → src/panel.js
  ├─ settingsWin  520×800 普通窗口                                      ← preload → src/settings.js
  ├─ Tray         左键叫出桌宠；菜单：出来/躲起来 · 安静一会儿/结束安静 · 设置 · 退出
  └─ IPC          14 个 handle 通道 + 2 个 on 事件；每次变化向所有窗口广播完整视图模型
渲染端（三扇窗口均为 contextIsolation + sandbox + nodeIntegration:false）
```

值得保留的工程性质【实证】：

- 调度器是**纯 reducer**：`tick(state, now, dt)`、`applyAction(state, action, now)` 都把时间当参数传入，不读全局时钟，因此 15 条测试不需要任何 mock 就能确定性地跑完。这正好是 Phase 02 需要的形状。
- `figure.cjs` 示范了正确的拆法：纯计算 + 独立单测，不碰 Electron。
- `sanitize()`（scheduler.cjs:62）对设置做白名单 + 钳位，`migrate()`（:141）对未知键直接丢弃——迁移新设置时应沿用这两个模式。
- `collectCopy()`（:480）把所有可能出现的文案收拢到一处，配合 `BLAME_PATTERN`（:27）和字体子集测试，形成两道自动守卫（不指责、不缺字）。
- 渲染端安全基线到位：三扇窗口都是 `contextIsolation: true, nodeIntegration: false, sandbox: true`（main.cjs:286–292、329–334、422–427）；全仓库没有任何网络代码；有单实例锁（:26）。

### 2.3 现有代码在目标职责链上的落位

目标链（PRD §8）：OS Adapter → Context Engine → Health Engine（Evidence Registry + Policy Evaluator + Clock）→ Intervention Scheduler → Companion Presenter；用户动作 → Event Recorder。

| 目标职责 | 现在由谁承担 | 缺口 |
|---|---|---|
| OS Adapter | 没有。只有 `setInterval` 本身；没有 `powerMonitor`、系统空闲、锁屏、休眠、显示器事件 | 整体新增（Phase 03） |
| Context Engine | 一个隐含假设：应用在跑 = 用户在用眼。唯一的上下文判断是「tick 间隔超过 60 秒视为睡眠」 | 整体新增（Phase 03） |
| Health Engine | 到期判断散在 `tick()` 里；时钟是 main.cjs 的墙钟差值；Evidence Registry 不存在 | 新增；时钟需换成单调源（Phase 02） |
| Intervention Scheduler | `tick()` 的固定优先级 + `deferOthers()` + `openPrompt()` | 重写：合并、去重、免打扰、过期（Phase 04） |
| Companion Presenter | `present()` / `viewModel()` + 三扇窗口的渲染 + 托盘 | 保留外壳，扩展 Today、依据、数据页（Phase 05） |
| Event Recorder | 没有 | 新增，opt-in（Phase 02 定契约，之后落地） |

## 3. 状态管理

### 3.1 状态形状【实证】

`state = { settings, runtime, now }`（`now` 只在 `createState` 时写入，之后没人读，也不会被保存）。

| `settings`（12 个键） | 默认值 | 钳位范围（`sanitize`） | 设置页可选档位 |
|---|---|---|---|
| `eyeEnabled` | true | 布尔 | 开关 |
| `eyeIntervalMin` | 20 | 5–120 | 10 / 20 / 30 / 45 / 60 |
| `restSec` | 20 | 5–180 | 10 / 20 / 30 |
| `postponeMin` | 5 | 1–60 | 5 / 10 / 15 |
| `standEnabled` | false | 布尔 | 开关 |
| `standIntervalMin` | 60 | 10–240 | 30 / 45 / 60 / 90 |
| `waterEnabled` | false | 布尔 | 开关 |
| `waterIntervalMin` | 45 | 10–240 | 30 / 45 / 60 / 90 |
| `bedtimeEnabled` | true | 布尔 | 开关 |
| `bedtime` | `'23:00'` | `HH:MM` 且时分合法 | 时间输入框 |
| `sound` | false | 布尔 | 开关 |
| `openAtLogin` | false | 布尔 | 开关 |

| `runtime`（持久化） | 含义 |
|---|---|
| `quiet`、`hidden` | 安静、躲起来 |
| `phase` | `idle` / `prompt` / `resting` / `afterglow` |
| `promptKind`、`preview` | 当前提示属于哪类、是否为设置页「试一次」的预览 |
| `afterglow`、`afterglowMs` | 动作之后那句话及其剩余显示时间 |
| `restRemainingMs` | 休息倒计时 |
| `eyeRemainingMs`、`standRemainingMs`、`waterRemainingMs` | 三个规则的剩余毫秒 |
| `bedtimeDismissedKey` | 当晚已提示过的日期键 |
| `welcomed` | 是否已说过第一句问候 |
| `position` | 窗口位置 `{ x, y, width, height }` |

### 3.2 相位机【实证】

| 相位 | 进入条件 | 退出动作 → 去向 | 计时是否在走 |
|---|---|---|---|
| `idle` | 初始；余辉结束 | 某规则到期 → `prompt`；首次运行 → `afterglow`（一句问候） | 走；安静或躲起来时停 |
| `prompt` | 某规则到期，或设置页预览 | 「看 N 秒」→ `resting`（仅护眼）；跳过 / 推迟 / 知道了 / 今天先不用 → `afterglow`；对应规则被关掉 → `idle`；开安静或躲起来 → `idle` | **全部停** |
| `resting` | 护眼提示上点「看 N 秒」，或面板「现在就休息一下」 | 倒数到 0 → `afterglow`；「先回来」→ `afterglow`；开安静或躲起来 → `idle` | 只有休息倒数在走；躲起来时停 |
| `afterglow` | 各动作之后 | 显示时间用完 → `idle` | 不走 |

### 3.3 计时语义【实证，括号内为探针或测试编号】

1. 护眼、起身、喝水是三个独立的毫秒倒计时；睡前按本地墙钟判断。
2. `dt` 取自 `Date.now()` 差值，只有 `0 < dt ≤ 60 秒` 才计入（P6：45 秒、60 秒计入；60.001 秒、负值、缺失都不计）。没有单调时钟，也没有挂起事件——睡眠靠「下一拍间隔很大」被动排除。
3. 应用关闭期间不计时：剩余毫秒原样存、原样读。
4. 安静或躲起来：`tick` 直接返回，三个倒计时全部冻结（`tick` :353；测试 `quiet and hide pause the eye timer`）。
5. 一条提示挂着：`tick` 直接返回，其余计时全部冻结（:351；测试 `while a prompt is up, other reminders wait`；预览提示同理，P9）。
6. 同时到期：固定优先级 睡前 > 护眼 > 起身 > 喝水；没被选中的到期项统一推到一个「推迟时长」（默认 5 分钟），而不是各自的间隔（`deferOthers` :108；P8）。
7. 处置对计时的影响：跳过、知道了 → 重置为整段间隔；推迟 → 重设为推迟时长；休息倒数结束或提前结束 → 重置为整段；休息途中开安静或躲起来 → 休息作废，同样重置为整段（P1、P2、P3）。
8. 睡前：从所设时间起 2 小时窗口内提示一次；「知道了」和「今天先不用提醒」都会让当晚不再提示（:91–102、:296–305；P7）。
9. 改设置：缩短间隔立即生效（取较小的剩余值），拉长间隔不延长当前剩余；起身、喝水由关到开时重置为整段；护眼由关到开时不重置（:169–191；P5、P5b）。

### 3.4 持久化与迁移

【实证】除特别标注外。

- **位置**：`<userData>/state.json`（main.cjs:50–52）。目录名按应用名取——依 Electron 对 `productName` 的规则应为「护眼精灵」【推断，没有读取本机目录】。
- **时机**：每次 IPC 动作之后立即保存；运行中每 30 秒有变化就保存；退出时保存。
- **内容**：`{ settings, runtime }`。运行态里混着界面相位、当前提示、余辉文案与剩余时间、三个计时余量、安静与躲起来、问候标志、睡前去重键、窗口位置。
- **没有 schema 版本字段。**
- **写入**：`fs.writeFileSync` 直接覆盖，不是原子写（:62–68）。
- **读取**：任何异常——文件不存在、JSON 损坏、权限不足——都回到全新默认状态（:54–60）。下一次保存会覆盖原文件。
- **`migrate()`**：设置走白名单 + 钳位；运行态的已知键原样拷贝，只对数值、相位、位置做最低限度校验；界面相位被原样恢复（P4）。
- 自检与截图模式改用系统临时目录，不碰真实数据（:20–22）。

## 4. 现有能力清单（原型已经做到的）

| # | 能力 | 证据 |
|---|---|---|
| C01 | 透明置顶桌宠窗口；显示不抢焦点；关窗即躲起来，退出走托盘 | main.cjs `createPetWindow`、`showPet`；single instance |
| C02 | 逐像素点击穿透（人物可见像素 + 4px 外圈 + 气泡），其余透明处点得到底下的应用；拖动；位置保存与多屏钳位恢复（含旧窗口尺寸迁移） | `figure.cjs`；main.cjs `maskFor`、`checkCursor`、`watchForwardedMoves`、`clampPos`、`placePet`；`pet.js` 拖动 |
| C03 | 右键独立面板，贴人物轮廓择位（左 → 上 → 右）：三行倒计时、现在休息、安静、设置、躲起来、退出 | `panel.*`；`placePanel` |
| C04 | 托盘：左键叫出；出来/躲起来、安静一会儿/结束安静、设置、退出 | `createTray`、`rebuildTray` |
| C05 | 设置页：四类提醒的开关与固定档位、睡前时间、可选提示音、开机自启、「试一次」预览 | `settings.*` |
| C06 | 四条提醒：护眼（20 分钟 / 20 秒，开始、推迟、跳过，休息倒数可提前结束）；起身与喝水（默认关，只有「知道了」）；睡前（默认开，到点后两小时内一次，可当天关） | `scheduler.cjs` `present`、`applyAction` |
| C07 | 安静模式（暂停计时并取消当前提示）；躲起来（同上，且窗口隐藏） | `setQuiet`、`setHidden`、`disarmSurface` |
| C08 | 长间隔不计入（睡眠超过一分钟不算用眼）；关闭期间不计时 | `GAP_MS`；测试 `a long sleep gap does not count as screen time` |
| C09 | 本地保存设置、计时余量、窗口位置；读不出时回默认 | `save`、`loadState`、`migrate` |
| C10 | 非指责文案，且有自动守卫；提示音默认关 | `BLAME_PATTERN`；测试 `no spoken line blames the person`；`sound: false` |
| C11 | 姿态与帧动画（精灵图）；减少动态效果时停在第 1 帧；偶尔打盹、伸懒腰并自动回到待机 | `sprite.js`、`pet.css`、`pet.js` |
| C12 | 内嵌字体子集，许可随包，缺字时测试报错 | `src/fonts/`、`tools/build-font.cjs`、`test/bubble-font.test.cjs` |
| C13 | 安全基线：隔离的渲染端、无网络代码、单实例锁 | §2.2 |
| C14 | Electron 自检与截图（开发期） | `runSelftest`、`shootPair`、`captureSheet` |
| C15 | 项目记忆：恢复焦点、任务记录、决策与交接的落账规则 | `AGENTS.md`、`project/`、`work/` |

## 5. 差距清单（PRD ↔ 代码）

### 5.1 按功能需求

| 需求 | 现状 | 差距 |
|---|---|---|
| R01 远眺 | 20 分钟倒计时 + 20 秒休息倒数 + 三个按钮；**倒计时结束即视为完成** | 完成需要独立确认；「约 6 米」等表述待医学复核；文案若带数字需重切字体 |
| R02 活动间歇 | 「起身」默认 60 分钟，只有「知道了」 | 默认值 60 → 30；选择步行 5 分钟或短活动；区分坐站与步行的确认 |
| R03 长离屏休息 | 无对应功能 | 整体新增；与 R01、R02 的合并与覆盖规则 |
| R04 饮水提示 | 「喝水」默认关、45 分钟、只有「知道了」 | 间隔 45 → 60；工作窗口；「喝过了」后静默跳过；体积可选 |
| R05 饮水目标 | 无 | 整体新增（可选） |
| R06 睡前收尾 | 默认开、23:00、到点**之后**两小时内一次 | 改为主动启用；语义改为「计划入睡时间之前」提醒；免打扰优先 |
| R07–R09 | 无（P1 / P2） | 不阻塞 P0 |

### 5.2 按验收条目

「基线」一列：**已具备** = 现有代码已实现该行为；**部分** = 有一部分；**相悖** = 现有行为与判定标准相反；**无** = 没有对应实现。即使是「已具备」，本次也只做了读码核对，没有做人工测试或独立审核，所以 ACCEPTANCE 里仍然是待测。

| ID | 基线 | 差距与证据 |
|---|---|---|
| A01 | 部分 | 无账号；「引导」只有一句 5 秒的问候（`tick` :327–333）。没有目标选择，也没有可跳过的引导流程 |
| A02 | 部分 | 护眼默认开；起身、喝水默认关且未启用不触发（测试 `stand and water stay off until enabled…`）；**睡前默认开**（`DEFAULT_SETTINGS` :19），没有任何「用户确认启用」的步骤；旧设置可读（`migrate`），但没有备份、没有版本号 |
| A03 | 部分 | 四类规则可独立启停、按固定档位改参数；没有依据与来源版本查看；没有自定义取值 |
| A04 | 部分 | 默认 20 分钟 / 20 秒，可配；文案不含医学数值（「陪我看一会儿远处吧。」）。没有审核来源，谈不上「与审核来源一致」 |
| A05 | **相悖** | 倒计时结束即视为完成并重置整段间隔（`finishRest` :310–318；测试 `rest counts down…`）；提前结束同样重置整段（:274–283；P3） |
| A06 | 部分 | 文案不提坐姿（「要不要起来走两步？不想动也没关系。」）；默认 60 分钟；没有 5 分钟或短活动的选择 |
| A07 | 无 | 没有任何记录；「知道了」只重置计时（:285–294） |
| A08 | 部分 | 文案不暗示缺水（「水杯如果在旁边，可以喝一口。」）；默认间隔 45 分钟；没有工作窗口的概念 |
| A09 | 部分 | 不产生任何饮水量（因为什么都不记）；没有可选的体积输入 |
| A10 | 部分 | 没有目标，因而也不强制补齐；没有限液边界的说明 |
| A11 | 部分 | 可设时间；关闭后不触发（测试 `bedtime does not fire when it is turned off…`）；但默认开启，且是「到点之后」提醒，不是「计划入睡之前」 |
| A12 | 部分 | 同夜去重（`bedtimeDismissedKey`；P7）与跨午夜（测试）已有；**夏令时、时区变化、系统时钟调整既没有处理，也没有测试**——睡前判断用本地墙钟 `setHours`（:91–102），计时用 `Date.now()` 差值 |
| A13 | 部分 | 不推断坐姿、视线、步数、睡眠（因为没有任何感知）；但也不估计——应用在跑就计为用眼，这正是 PRD 说的语义缺口 |
| A14 | 无 | 没有输入检测，没有不确定状态 |
| A15 | 部分 | 睡眠与休眠：靠 tick 间隔超过 60 秒不计入（:324–325；测试 `a long sleep gap…`），不补记。**锁屏：没有监听，推断照常累计**【推断，需 M】。唤醒或恢复后，已到期的提醒立即弹出，没有宽限（P13 同理） |
| A16 | 部分 | 重启不回填（剩余毫秒原样存取）；但界面相位被原样恢复，重启后旧提示、休息倒数、余辉文案会复现（P4）；没有事件 id，没有幂等回执；保存非原子；损坏时静默重置（§7 BUG-01、BUG-02、BUG-03） |
| A17 | **相悖** | 安静 = 暂停全部计时并取消当前提示（`setQuiet` :193–199、`disarmSurface` :124–139、`tick` :353）；没有时长设置；恢复后按原计时继续 |
| A18 | 部分 | 旧「安静」事实上的效果接近暂停（计时停、提示取消）；但没有独立的「暂停」概念，没有感知可停，没有「新观察段」 |
| A19 | **相悖** | 躲起来 = 暂停计时 + 取消提示，并且没有任何通知渠道（`setHidden` :201–207、`hidePet` :155–164；P10） |
| A20 | 部分 | 至多一条提示（固定优先级，:355–370；P8）；其余到期项统一推迟一个宽限（:108–113），不按各自规则；没有合并，没有理由码 |
| A21 | 无 | 没有覆盖与合并满足的逻辑 |
| A22 | **相悖** | 跳过 = 重置整段间隔（:264–272；P1；测试断言 `eyeRemainingMs === 20 分钟`）；推迟 = 重设为推迟时长；没有「未知」——提示不响应就一直挂着，并冻结其余计时（:351） |
| A23 | 部分 | 一次只挂一条，不会排队轰炸；但提示永不过期，会无限期停留并冻结其余计时；没有唯一 ID，没有幂等 |
| A24 | 已具备 | 逐像素穿透（`figure.cjs`；main.cjs `checkCursor`、`watchForwardedMoves`）、拖动（`pet.js` :155–201）、多屏钳位恢复（`clampPos`、`placePet`）、不抢焦点（`showInactive`）。T-004 记录自检曾覆盖，**本次没有复验，人工验收也未完成**。运行中拔插显示器没有处理（没有任何 display 事件监听）【推断】 |
| A25 | 已具备 | 跳过 / 推迟 / 知道了 / 今天先不用（:382–439）；不锁屏；非指责文案有测试守卫；默认 `sound: false`，提示音是可选的轻声（`pet.js` `chime`）。本次没有做人工核验（M） |
| A26 | 部分 | 出来/躲起来、安静一会儿/结束安静、设置、退出（:177–189）；「暂停」与「静音」没有分开；没有「今天概览」「专注」 |
| A27 | 部分 | 右键面板有三行倒计时；没有 Today，没有估计、确认、未知的标注；没有健康分（因为什么都没有） |
| A28 | 部分 | 不记录行为历史；全仓库没有网络代码；设置页明示「推迟、跳过、关掉，都不会被记下来。」（`settings.html` :98）。opt-in 记录、查看、导出、删除都没有 |
| A29 | 部分 | 不采集任何输入内容，不截图，不用摄像头；也没有「权」可撤——没有任何感知与权限请求。未来的授权与撤回机制待建 |
| A30 | 无 | 没有 Evidence Registry；现有文案不含医学主张 |
| A31 | 部分 | 完全离线，没有模型，核心不依赖网络（天然满足前半句）；LLM 回退机制不存在，因为还没有 LLM |
| A32 | 部分 | 没有 LLM，因此天然成立。渲染端用 `innerHTML` 渲染主进程给的按钮文案（`pet.js` :60–66），目前来源是常量和受钳位的数字；接入 LLM 或外部链接之前必须收紧（§7 HARD-01） |
| A33 | 部分 | `migrate` 保留已知设置并丢弃坏的计时值（测试 `migrate keeps known settings…`）；不生成历史。**没有备份**；文件损坏时整体回默认值，随后被覆盖 |
| A34 | 部分 | 旧测试基线已记录（§11）；「有意变更对应新测试」要等变更发生才能验证 |
| A35 | 无 | 只有 README 一句「Windows 10 以上」；没有带 OS 版本的实测记录；macOS 没有任何配置或记录 |
| A36 | 无 | 没有测过。存在常驻轮询：光标每 4–16 毫秒一拍（`checkCursor` :242–256、`watchCursor`）、每秒一次 tick、桌宠窗口 `backgroundThrottling: false`（:291） |
| A37 | 部分 | 字体子集守卫与许可随包已有；精灵图动画尊重减少动态效果（`pet.css` :287–290）；按钮有 `focus-visible`。缺：开关按钮没有 `role="switch"` / `aria-checked`（`settings.html`）；桌宠气泡按钮没有键盘路径（窗口不获焦）；设置页开关的过渡没有减少动态效果规则（`settings.css` :175）；PRD 示例文案有 28 个字不在子集里（§10.3） |
| A38 | 无 | 没有非诊断、非治疗的声明页；现有文案不作诊断 |
| A39 | 无 | 没有接入（符合「没有假状态」） |
| A40 | 无 | 没有姿势指导与周趋势 |

## 6. 有意变更的旧行为与迁移（门禁 G06）

下表每一行的「旧行为」都是【实证】；「新语义」来自 PRD；「迁移与兼容」是**建议，待产品负责人确认**（DECISIONS PD-01、PD-02、PD-03、PD-04、PD-07）。最后一列列出会被波及的现有测试——按 A34，这些断言不能为了通过验收而删除，只能随语义变更显式迁移。

| # | 旧行为 | 新语义（PRD） | 迁移与兼容（建议） | 受影响的现有测试 |
|---|---|---|---|---|
| M1 | 安静 = 暂停全部计时，并取消当前提示或休息（取消时把该规则重置为宽限或整段间隔） | `QUIET` / `FOCUS` 只管呈现：继续已授权的估计，暂缓非主动提示；另有独立的 `PAUSED` | 旧安装保留「安静即暂停」，直到用户确认切换；新安装用新语义（PD-01） | `quiet and hide pause the eye timer`；`quiet pauses an open prompt instead of keeping the bubble up`；`an explicit preview still shows while quiet…` |
| M2 | 躲起来 = 暂停 + 没有任何提醒（没有通知渠道） | `HIDDEN` 只管呈现；默认托盘低打扰通知，可关 | 同 M1 | `quiet and hide pause the eye timer` |
| M3 | 跳过、知道了、今天先不用 → 该规则计时重置为整段间隔，不留任何记录 | 跳过只结束本次提示，不重置真实暴露估计；推迟只改展示计划；无响应 = 未知 | 对用户可见的提醒节奏可以保持「按配置再次提醒」；Today 里的连续工作估计不再清零（PD-04） | `skip and postpone restart without any compliance record`（其中断言 `eyeRemainingMs === 20 分钟` 需要迁移） |
| M4 | 休息倒数结束 = 完成，重置整段；提前结束同样重置整段 | `timer_finished` 不等于 `confirmed`；按实际时长决定覆盖哪条规则 | 追问可选，不响应记为未知（PD-04） | `rest counts down, can end early, and does not shorten the next interval` |
| M5 | 睡前默认开启、23:00，到点后两小时内提醒一次 | 主动启用；用户填计划入睡时间；提前离屏；免打扰优先 | 旧安装保留旧语义（晚间提醒时间），直到用户设置计划入睡时间（PD-02、PD-07） | `bedtime fires only inside its window and once per night…`；`bedtime does not fire when it is turned off…` |
| M6 | 起身默认 60 分钟、喝水默认 45 分钟；只有「知道了」 | 活动候选 30 分钟、饮水检查 60 分钟；有「开始活动」「喝过了」等确认 | 旧安装保持已存的值；新安装用新默认（PD-07）；数字在医学复核前不以医学建议的口径展示 | `stand and water stay off until enabled, and dismiss is not a check-in` |
| M7 | 提示挂着时所有计时冻结；同时到期按固定优先级，其余统一推迟一个宽限 | 估计与提示解耦；到期状态与主动提示分离；合并、去重、过期 | 对用户没有迁移问题 | `while a prompt is up, other reminders wait`；`bedtime does not fire… a due eye reminder waits one grace period` |
| M8 | 计时用墙钟差值；没有单调时钟，没有锁屏与休眠事件 | 单调时钟 + 显式的锁屏、睡眠、时钟跳变处理 | 纯内部变更；「重启不回填」的行为保持 | `a long sleep gap does not count as screen time`（语义保留，实现替换） |
| M9 | 「应用在跑 = 用眼」：锁屏、离开、阅读都计为用眼 | 无输入 5 分钟 → 不确定；锁屏与睡眠停止累计；可声明「仍在工作」 | 新增感知需要授权与撤回；平台不支持时显示未知 | 无 |
| M10 | 首次运行只有一句 5 秒问候 | 可跳过的首次引导（目标、节奏、权限说明） | `welcomed` 可复用为「已看过旧问候」；旧用户升级后是否再看一次引导待定（PD-13） | `welcome is a single quiet hello` |
| M11 | 不记录任何行为；设置页明示「推迟、跳过、关掉，都不会被记下来。」 | 可选的本地历史（查看、导出、删除） | 记录范围必须与这句既有承诺对齐（PD-03）；改这句话要同步改自检断言 | 自检里对设置页脚注原文的断言（main.cjs `runSelftest`） |
| M12 | 重启后原样恢复界面相位（旧提示、休息倒数、余辉文案） | 重启不回填不可观测时长；过期提示不排队 | 迁移时把界面相位归零，只保留设置与必要的去重键（PD-02） | `migrate keeps known settings and drops corrupt timers`（可加断言） |
| M13 | 文案固定：5 句提醒语、若干句动作后的回话、4 句点击语 | 新增合并提示、依据、未知、非诊断声明等文案 | 字体子集需要重切；`BLAME_PATTERN` 守卫保留并扩展 | `no spoken line blames the person`；自检里的逐句文案断言 |
| M14 | 托盘四项：出来/躲起来、安静、设置、退出 | 托盘增加分开的暂停与静音、今天概览、专注 | 新增项不应破坏旧项（A26） | 无 |

## 7. 只读审计发现的缺陷与加固待办

全部记为**待办**，本次没有修改。级别是审计者的判断：中 = 可能让用户丢失设置或看到不该看到的状态；低 = 影响小或只在边角条件下出现；建议 = 加固或清理。

| ID | 级别 | 现象 | 证据 | 影响与建议归属 |
|---|---|---|---|---|
| BUG-01 | 中 | `state.json` 读不出来（JSON 损坏、权限等）时静默回到默认设置，下一次保存就覆盖原文件；没有备份，没有提示 | main.cjs `loadState` :54–60（catch 全部异常）、`save` :62–68 | 用户的全部设置丢失且无法恢复。归属：Phase 02 的存储接口设计、Phase 05 的迁移（A33） |
| BUG-02 | 中 | 保存不是原子写 | 同上，`writeFileSync` 直写 | 写到一半崩溃或断电 → 文件截断 → BUG-01。归属：同上 |
| BUG-03 | 中 | 界面相位（提示、休息、余辉）连同余辉文案被原样持久化并恢复：重启后旧提示、休息倒数、旧回话会复现；休息倒数还会接着走 | `migrate` :146–150、:160；P4 | 与 A16、A23 冲突。归属：Phase 02 定迁移契约时处理（M12） |
| BUG-04 | 低 | 护眼提醒在已经到期时被关掉，再打开后第一拍立即弹出；起身与喝水同样操作则会重置为整段间隔，行为不一致 | `updateSettings` :169–191；P5、P5b | 小的体验毛刺。归属：随 M6 的默认值处理一并修 |
| BUG-05 | 低 | `window:setPos` 没有校验数值，非数字会一路传到 `setPosition` | main.cjs :503–508 | 目前只有自家渲染进程会调用，影响小。归属：IPC 加固 |
| HARD-01 | 建议 | 三扇窗口共用同一个 preload 与全量 API（面板也能调用退出、改设置）；没有按窗口的通道白名单；HTML 没有 CSP；没有 `will-navigate` / `setWindowOpenHandler` 防护 | `preload.cjs` :3–25；main.cjs `registerIpc` :450–538 | 现在没有远程内容、渲染端隔离到位，风险低。**在引入 Evidence 外部链接或 LLM 文案之前必须收紧**（A32） |
| HARD-02 | 建议 | 自检与截图约 550 行写在生产入口文件里，随应用一起加载 | main.cjs :562–1104 | 阅读负担与误触风险。归属：Phase 03 前后移到开发期独立文件 |
| PERF-01 | 待测 | 光标轮询（4–16 毫秒一拍）+ 每秒 tick + `backgroundThrottling: false`；每次广播都重建托盘菜单（:75–83、:177–189） | 见左 | A36 的实测对象。归属：Phase 05 / 06；换事件驱动后复查 |
| A11Y-01 | 低 | 开关按钮没有向辅助技术暴露开/关状态；桌宠气泡按钮没有键盘路径；设置页开关过渡不响应减少动态效果 | `settings.html`；`pet.html` :10；`settings.css` :175 | A37。归属：Phase 05 |
| TOOL-01 | 低 | 精灵图生成工具的 `analyze` 模式引用了一个不存在的常量 `IDLE`（工具重构成 `POSE_JOBS` 后遗留）；该工具以 `nodeIntegration: true`、`webSecurity: false` 开窗 | `tools/make-sheets.js` :440–464、:185–188【推断，未运行】 | 不在运行路径。归属：顺手清理 |
| DOC-01 | 低 | README 写「需要 WebView2」——Electron 自带 Chromium，并不依赖系统 WebView2【推断】；「Windows 10 以上」没有实测记录支撑 | README「运行」一节 | 文档准确性。归属：Phase 05 / 06 的平台验证 |
| MEM-01 | 低 | 项目记忆校验器 `--full` 在本次改动**之前**就报 2 个错误：`work/active/T-002-pose-anim/task.yaml:35` 与 `work/active/T-003-ui-theme/task.yaml:26`——`notes` 用了块标量（`>-`），而协议只接受扁平 YAML | 本次实跑校验器的输出 | 既有问题，不是本次引入；这两个任务文件不在本次范围，没有改动。归属：由人决定何时修 |
| DEP-01 | 待核对 | Electron 37.10.3 是否仍在安全支持窗口内，没有联网核对；没有 CI；没有打包与签名配置 | `package.json`、lockfile | 依赖审计。本阶段按约束不升级。归属：Phase 02 之前的独立审计 |
| ASSET-01 | 待确认 | 人物立绘是用户提供的，仓库里没有来源或授权记录；`assets/icon.ico` 没有被代码引用；`src/poses/sheets/stand.png`、`stretch.png` 已不引用（T-002 记录为留档）；仓库没有顶层 LICENSE | 文件清单与 T-002 记录 | 分发或发布之前要确认。归属：Phase 06 发布检查之前 |

## 8. 处置建议：保留 / 重构 / 拆分 / 新增

这些是**工程建议**，不是已确认的决定。它们不冻结技术栈：所有「新增」都只描述职责。

| 单元 | 建议 | 内容 |
|---|---|---|
| `electron/figure.cjs`、`icon.cjs` | **保留** | 纯计算、有测试，与 VibeHealth 的改动无关 |
| `src/pet.*`、`sprite.js`、立绘与精灵图、字体 | **保留** | 视觉与陪伴感是产品身份。T-002–T-005 还在等人工验收，应先验收再动（DECISIONS PD-14）。`pet.js` 里只有渲染与本地小动作逻辑，将来只换数据来源 |
| `src/panel.*` | **保留外壳，重构内容** | 面板窗口与择位逻辑不动；状态行从三行倒计时改为 Today 的摘要；动作区加入专注、暂停 |
| `src/settings.*` 的主题与布局 | **保留** | 配色、字体、鲸尾纹样沿用 |
| `src/settings.*` 的内容 | **重构** | 按类别重组；新增依据、数据与权限页；补可访问性 |
| `electron/preload.cjs` | **保留并收紧** | 继续用 `contextBridge` 的最小接口；按窗口收紧通道；补输入校验 |
| 渲染端安全基线 | **保留并加固** | 隔离配置原样保留；补 CSP 与导航防护（HARD-01） |
| `src/scheduler.cjs` 的纯 reducer 风格、`sanitize` / `migrate` 模式、文案守卫 | **保留** | 直接带进新引擎 |
| `src/scheduler.cjs` 的 `tick()` | **拆分** | 时钟记账 → Clock；上下文与估计 → Context Engine；到期判断 → Policy Evaluator；多规则仲裁 → Intervention Scheduler |
| `src/scheduler.cjs` 的 `present()` / `viewModel()` | **拆分** | 展示逻辑归 Companion Presenter；调度只输出状态与理由码 |
| `src/scheduler.cjs` 的 `applyAction()` | **拆分并重构** | 单条介入的生命周期（含幂等）+ 动作记录；语义按 M3、M4 变更 |
| `src/scheduler.cjs` 整个文件及其 15 条测试 | **过渡期保留** | 新引擎与它并存，旧测试作为旧行为的特征测试一直保留到切换（PHASE02-HANDOFF §3 的 EC-5） |
| `electron/main.cjs` 的 `startClock` | **重构** | 换单调时钟，接入挂起、恢复、锁屏、时钟跳变事件 |
| `electron/main.cjs` 的 `loadState` / `save` | **拆分** | 独立的存储服务：原子写、备份、带版本的迁移 |
| `electron/main.cjs` 的 `registerIpc` | **拆分** | 独立的 IPC 边界：校验、按窗口白名单 |
| `electron/main.cjs` 的窗口、托盘、逐像素命中、面板摆位 | **保留** | 这是本机按 Windows 实测调出来的部分，不要重写 |
| `electron/main.cjs` 的 `runSelftest` 及截图 | **拆分** | 移到开发期独立文件，不随生产入口加载 |
| OS Adapter | **新增** | `powerMonitor` 的锁屏、解锁、挂起、恢复；系统空闲；显示器增删。各平台的权限与行为需实测 |
| Context Engine | **新增** | 六态模型、暴露估计、未知区间 |
| Health Engine | **新增** | Evidence Registry、规则定义、Policy Evaluator、Clock |
| Intervention Scheduler | **新增** | 合并、去重、免打扰、过期 |
| Event Recorder 与存储 | **新增** | opt-in 的动作记录；查看、导出、删除 |
| 通知渠道 | **新增** | 躲起来之后的托盘低打扰通知 |
| `package.json` 的脚本 | **保留** | `npm test` 继续纯 Node；`selftest` 依赖 Electron 二进制 |
| `tools/build-font.cjs` | **保留** | 新文案落地时的必经工具（§10.3） |

建议的落地方式是**新增而非替换**：Phase 02 的引擎作为新模块与现有 `scheduler.cjs` 并存，应用的运行行为在 Phase 05 切换之前保持不变。这样旧测试始终是绿的，新语义可以在新测试里单独验证。

## 9. 平台支持现状

| 项 | 现状 |
|---|---|
| 声明 | README：「需要 Node.js 18 以上，Windows 10 以上（带 WebView2）」 |
| 实测记录 | 仓库里没有带 OS 版本、机器配置的实测记录。T-004 的 notes 记录了本机的若干 Windows 行为：主进程定时器最快约 15.6 毫秒一拍；`setIgnoreMouseEvents(true, { forward: true })` 在 Windows 上靠全局低级鼠标钩子转发鼠标移动，会先触发 `before-mouse-event`。记录里注明「换 Electron 大版本要重验」 |
| macOS | **没有任何配置、代码分支或实测记录**。代码用的都是 Electron 的跨平台 API，但以下各项都没有验证：透明置顶窗口与点击穿透的表现、全屏与多桌面行为、托盘、开机自启（`app.setLoginItemSettings`）、字体回退（回退链里有 `STKaiti`，界面的 UI 字体回退链只有 Windows 字体）、签名与公证 |
| 打包与分发 | 没有。当前只能 `electron .` 开发运行 |
| 高 DPI | 立绘 450×340 按 225×170 个 CSS 像素显示；没有针对缩放比例的处理或记录【未核验】 |

结论：目前只能声称「在开发机上以 Windows 为目标运行」。任何其他说法都违反 A35。

## 10. 依赖、资源与许可证

### 10.1 依赖

- 运行时依赖：无。
- 开发依赖：`electron@37.10.3`，连同它的传递依赖全部锁定在 lockfile 里。
- 测试与工具链：Node 内置的 `node:test`，没有测试框架、没有打包器、没有 TypeScript。
- 开发工具的隐含依赖：重切字体需要 Python 的 `fonttools` 与 `brotli`，以及**原字体文件**（`tools/build-font.cjs` :63–71）；仓库里只有切好的子集，没有原字体。

### 10.2 资源与许可证

| 资源 | 状况 |
|---|---|
| 霞鹜文楷子集（`src/fonts/lxgw-wenkai-medium.woff2`，46872 字节，267 字） | SIL Open Font License 1.1，许可全文在 `src/fonts/OFL.txt`，测试会检查许可存在。OFL 带一条**附加许可**：子集化或转成 WOFF/WOFF2 的修改版可以继续使用保留字体名，前提是只作网页字体投递、不作为可安装的桌面字体发布。本项目把 woff2 随应用投递给自家渲染端，落在这一条之内；不要把这个 woff2 单独拿去当字体包分发 |
| 人物立绘与精灵图（`src/poses/`） | T-001 记录为用户提供的立绘，其余姿势由工具从站立图改出。仓库里**没有来源或授权记录**【未核验】 |
| `assets/icon.ico` | 139338 字节，没有被任何代码引用 |
| 项目许可证 | 仓库没有顶层 LICENSE；`package.json` 标记 `private: true` |

### 10.3 字体子集对文案的硬约束

【实证】桌宠说话用的字体只带界面上用到的字。`tools/build-font.cjs` 扫描 `src/` 下 `cjs`、`js`、`html` 里的字符串，收集非 ASCII 字符，生成 `src/fonts/glyphs.txt`；`test/bubble-font.test.cjs` 断言三件事：字符表是最新的、文案用到的字都在表里、子集是照当前字符表切的。所以**任何新文案只要用到表外的字，`npm test` 就会红**，这是好事。

实测：PRD §4.3 的四句示例文案，加上「为什么提醒我」「今天概览」「暂停健康计时」「依据」等新入口文案，一共缺 28 个字：

```text
视线移经工作手话几离划尾顺便屏幕为什么仍概览暂健康依据活
```

含义：Phase 05 文案落地时必须重切字体，这需要原字体文件和 Python 工具链，两者都不在仓库里。这件事应当写进 Phase 05 的依赖清单，现在不必处理。

## 11. 测试基线与本次实跑记录

### 11.1 单元测试（`npm test`）

本次 2026-12-04 在 `581e074`、Node v24.13.0 上实跑：**31 条，通过 31，失败 0**，耗时约 160 毫秒。测试不写任何文件，实跑前后 `git status` 均为空。

| 文件 | 条数 | 覆盖什么 | 与新版语义的关系 |
|---|---|---|---|
| `test/scheduler.test.cjs` | 15 | 到期提示、长间隔、安静与躲起来暂停计时、跳过与推迟、休息倒数、预览、起身喝水默认关、睡前窗口与同夜去重、提示互斥、关闭规则、问候、非指责文案、迁移 | 其中约 9 条断言的是**将要被有意改变**的旧行为（§6 最后一列）。它们是旧行为的特征测试，应保留到切换为止 |
| `test/figure.test.cjs` | 13 | 轮廓掩膜、点击命中、面板摆位 | 不受影响 |
| `test/bubble-font.test.cjs` | 3 | 字体子集与许可 | 新文案落地时会触发 |

### 11.2 没有运行的检查及原因

| 命令 | 为什么没跑 |
|---|---|
| `npm run selftest` | ① 会弹出可见的设置窗口并操作桌宠窗口，而用户正在用这台机器的鼠标；② 会覆盖仓库根目录的 `preview-*.png` 与 `selftest-result.json`；③ 本 worktree 没有安装 Electron 二进制；④ 如果用户的桌宠正在运行，单实例锁会让它直接以退出码 1 结束 |
| `npm run shot` | 会开可见窗口并覆盖 `preview-shot.png`；同上③ |
| `npm start` | 会开窗；同上③ |

因此 T-002–T-005 里记录的「selftest 绿」**本次没有复验**，只是转述。

### 11.3 测试架构评价

- 好的一面：纯函数 + 时间注入，单测不需要 mock；三个测试文件都在 200 毫秒内跑完。
- 缺的一面：`main.cjs` 的任何逻辑都没有单测（存储、IPC、托盘、窗口）；没有夏令时与时区的测试；没有锁屏、休眠场景；渲染端只有自检覆盖。
- Phase 02 起的测试应继续用 `node:test` + 假时钟，保持 `npm test` 纯 Node、不需要 Electron。

## 12. 未核验项

| # | 事项 | 为什么没核验 | 怎么核验 |
|---|---|---|---|
| U01 | 锁屏期间计时是否照常累计 | 不能在这台机器上锁屏 | 真机：开着桌宠锁屏 25 分钟再解锁（M） |
| U02 | 运行中拔掉显示器后桌宠的位置 | 需要多显示器硬件 | 真机（M） |
| U03 | 多显示器非矩形排布下的钳位效果（`clampPos` 取的是所有显示器工作区的外接框） | 同上 | 真机（M） |
| U04 | 高 DPI 缩放下的显示与命中 | 同上 | 真机（M） |
| U05 | 空闲时的 CPU 与内存（A36） | 没有启动应用；没有指定的硬件与测量窗口 | Phase 05 / 06 按预算实测 |
| U06 | macOS 上的一切 | 没有设备，也不在本次范围 | 需要真机与签名配置（PD-05） |
| U07 | Electron 37.10.3 的安全支持窗口 | 没有联网 | 依赖审计（DEP-01） |
| U08 | 用户数据目录的实际名称与位置 | 按约束不读取用户数据 | 迁移方案定稿时由本人在自己机器上确认 |
| U09 | README「WebView2」的说法 | 属于对 Electron 的一般认识，未实测 | Phase 06 平台验证时顺带确认 |
| U10 | 人物立绘的来源与授权 | 仓库内没有记录，只有本人知道 | 需要产品负责人确认（ASSET-01） |
| U11 | `state.json` 损坏后的真实表现 | 不能拿真实用户数据做实验 | Phase 02 用合成夹具写单测（A33） |
| U12 | T-004 记录的 Windows 定时器粒度与鼠标钩子行为 | 没有运行 Electron | 换 Electron 大版本或换平台时重验 |
| U13 | `npm run selftest` 当前是否仍为绿 | 见 §11.2 | 在没有干扰的时段、装好 Electron 二进制后运行 |
| U14 | 全部医学信源 | 不在本次范围；Phase 00 的信源清单也不在交付包里 | DECISIONS §5 |
| U15 | 夏令时与时区切换下的睡前提醒 | 现有代码没有处理，也没有测试 | Phase 02 用假时钟写单测（A12） |
| U16 | `tools/make-sheets.js` 的 `analyze` 模式是否真的报 `ReferenceError` | 读码推断；运行它需要 Electron | 清理该工具时顺带确认 |

## 附录 A · 调度器探针

探针只调用 `src/scheduler.cjs` 的纯函数，全程内存态，不写文件。结果【实证】：

| 编号 | 做了什么 | 结果 |
|---|---|---|
| P1 | 护眼提示上点「跳过」/「过 5 分钟」 | 剩余时间变为 20 分钟 / 5 分钟 |
| P2 | 20 秒的休息走到第 5 秒时开安静 / 躲起来 | 相位回到 idle，剩余时间变为 20 分钟（被中断的休息被当成已完成） |
| P3 | 开始休息 1 秒后点「先回来」 | 回话「回来就好。」，剩余时间变为 20 分钟 |
| P4 | `migrate` 读入磁盘上的界面相位 | `prompt` 原样恢复并显示护眼气泡；`resting` 带着 12 秒余量恢复；`afterglow` 的文案原样恢复（任意文字） |
| P5 | 护眼到期时关掉，再打开，走一拍 | 立即弹出护眼提示 |
| P5b | 对照：起身关掉再打开 | 重置为整段 60 分钟 |
| P6 | 初始剩余 10 分钟，不同 `dt` | 45 秒 → 9.25；60 秒 → 9；60.001 秒 → 10；负 5 秒 → 10；缺失 → 10 |
| P7 | 睡前提示上点「知道了」/「今天先不用提醒」 | 两者写入同一个去重键 `2026-12-04`，当晚不再提示；只有回话不同（「慢慢来。」/「今晚我不出声了。」） |
| P8 | 护眼、起身、喝水同时到期 | 弹护眼；起身与喝水都被推到 5 分钟。23:10 且睡前开启时四项同时到期 → 弹睡前，其余推到 5 分钟 |
| P9 | 预览气泡开着时走一拍（60 秒） | 相位仍为 prompt，护眼剩余时间不变（10 分钟） |
| P10 | `migrate` 读入 `quiet: true, hidden: true` | 原样恢复；姿态 `still`，没有气泡，不允许小动作 |
| P11 | 传入未知动作字符串 | 状态不变，不抛错 |
| P12 | 越界的设置值 | 被夹到：间隔 5、休息 180、推迟 1、起身 10；`'25:00'` 被拒绝，保留默认 |
| P13 | 还剩 1 秒时躲起来 1 小时，再出来走一拍 | 躲起来期间剩余仍是 1000 毫秒；出来后立即弹出护眼提示 |
| P14 | 睡前窗口键 | 22:59 → 无；23:00 → 当天；次日 00:59 → 前一天；次日 01:00 → 无；格式非法 → 无 |
| P15 | 现有调度器文案 | 25 句，80 个不同的非 ASCII 字符 |

可直接复跑的片段（在仓库根目录执行）：

```bash
node -e "
const S=require('./src/scheduler.cjs'),MIN=60000;
const ready=(x)=>{const s=S.createState(0);s.runtime.welcomed=true;Object.assign(s.runtime,x||{});return s};
let r=S.applyAction(S.applyAction(ready(),'preview-eye'),'start-rest');r.runtime.restRemainingMs=15000;
console.log('P2', S.setQuiet(r,true).runtime.eyeRemainingMs/MIN);                 // 20
console.log('P4', S.migrate({runtime:{phase:'prompt',promptKind:'eye',welcomed:true}}).runtime.phase); // prompt
let s=S.updateSettings(S.updateSettings(ready({eyeRemainingMs:0}),{eyeEnabled:false}),{eyeEnabled:true});
console.log('P5', S.tick(s,1000,1000).runtime.promptKind);                        // eye
const d=(dt)=>S.tick(ready({eyeRemainingMs:10*MIN}),1000,dt).runtime.eyeRemainingMs/MIN;
console.log('P6', d(45000),d(60000),d(60001),d(-5000));                           // 9.25 9 10 10
const t=new Date(2026,11,4,23,10).getTime(),p=S.applyAction(ready(),'preview-bedtime');
console.log('P7', S.applyAction(p,'dismiss',t).runtime.bedtimeDismissedKey, S.applyAction(p,'dismiss-today',t).runtime.bedtimeDismissedKey); // 2026-12-04 2026-12-04
let h=S.tick(S.setHidden(ready({eyeRemainingMs:1000}),true),3600000,3600000);
console.log('P13', h.runtime.eyeRemainingMs, S.tick(S.setHidden(h,false),3601000,1000).runtime.phase); // 1000 prompt
"
```

## 附录 B · 实际读取的文件与函数

**全部 39 个受控文本文件都已通读**（`package-lock.json` 是用脚本解析后看的依赖清单，没有逐行读）。18 个二进制文件只登记了大小，没有查看内容。

| 文件 | 读到的函数 / 内容 |
|---|---|
| `electron/main.cjs`（1132 行，全） | `stateFile` `loadState` `save` `persistSoon` `broadcast` `publish` `corner` `clampPos` `placePet` `showPet` `hidePet` `toggleQuiet` `applyLogin` `rebuildTray` `createTray` `setMouseIgnored` `cursorInsideWindow` `maskFor` `checkCursor` `watchCursor` `watchForwardedMoves` `createPetWindow` `createPanelWindow` `isRect` `placePanel` `showPanel` `hidePanelWin` `openSettings` `quitApp` `dispatch` `registerIpc` `startClock` `shootPair` `captureSheet` `until` `runSelftest`，以及文件末尾的启动段 |
| `electron/preload.cjs`（25 行，全） | `contextBridge` 暴露的 17 个方法 |
| `electron/figure.cjs`（126 行，全） | `buildMask` `cursorHits` `figureRect` `placePanel` |
| `electron/icon.cjs`（219 行，全） | `trayPng` `circlePng` |
| `src/scheduler.cjs`（523 行，全） | `createState` `sanitize` `dateKey` `bedtimeOccurrenceKey` `graceMs` `deferOthers` `clearSurface` `disarmSurface` `migrate` `updateSettings` `setQuiet` `setHidden` `setPosition` `openPrompt` `applyAction` `finishRest` `tick` `present` `viewModel` `collectCopy` |
| `src/pet.js`、`panel.js`、`settings.js`、`sprite.js`、`preview.js`（全） | 渲染逻辑、姿态表、预览页 |
| `src/pet.html`、`panel.html`、`settings.html`、`preview.html`（全） | 结构、可访问性属性、设置页脚注 |
| `src/pet.css`、`panel.css`、`settings.css`、`preview.css`（全） | 字体、焦点样式、减少动态效果规则 |
| `test/scheduler.test.cjs`、`figure.test.cjs`、`bubble-font.test.cjs`（全） | 31 条测试逐条读了断言 |
| `tools/build-font.cjs`（全）、`make-sheets.js`（全）、`compare-stand.ps1`、`zoom-stand.ps1`（全） | 字体子集流程、作图工具、对比脚本 |
| `src/fonts/OFL.txt`（全）、`glyphs.txt`（全）、`manifest.json` | 许可条款、字符表 |
| `package.json`、`.gitignore`、`README.md`、`AGENTS.md`、`project/state.yaml` | 脚本、忽略规则、现有说明、项目契约 |
| `work/active/T-001…T-005/task.yaml`（全） | 既往目标、边界、人工决策与待验收项 |
| 交付包 4 个文件（全） | 本目录五份文档的来源 |

另外做的检索：全仓库搜索 `powerMonitor`、系统空闲、锁屏、休眠、`Notification`、`globalShortcut`、显示器事件、单调时钟、schema 版本、网络调用、导航与权限防护、CSP——除两处无关命中外**均无结果**，这是 §2.3 与 A15、A28、A29、A31 结论的依据。
