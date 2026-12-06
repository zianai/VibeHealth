# Phase 04 — 实测日志

§1–§8 是 2026-12-04 在同一台机器上的真实运行结果，描述的是当天终测时的状态；§9 是 2026-12-05 的收尾（T-011）。两者不同的地方以 §9 为准。没有跑的项目如实标 NOT_RUN / BLOCKED，不用合成结果顶替。

## 1. 环境

| 项 | 值 |
|---|---|
| 操作系统 | Windows 10.0.26200 x64 |
| Node / npm | v24.11.1 / 11.6.2 |
| Git 基线 | HEAD `51e3d35afd413d9fc8e2048f8820041d7bd6f66b`，分支 `main`，`origin/main` 相同 |
| 工作树 | 动工前已有上一个任务（T-009）的未提交修改；快照存于 `.baseline/phase04-start-2026-12-04/`（已加入 `.git/info/exclude`，不入库） |
| 依赖 | 没有新增、升级或移除；`package-lock.json` 未改动；只有 Electron 37.10.3 一个开发依赖（2026-12-05 起是 45.6.1，见 §9） |

## 2. 命令与退出码

| # | 命令 | 退出码 | 结果 |
|---|---|---|---|
| 1 | `npm test`（前测，改动前） | 0 | legacy 31、Health 107、Context 53、Intervention 48；0 失败 0 跳过 |
| 2 | `npm run test:companion` | 0 | **75** 条全部通过 |
| 3 | `npm test`（终测，改动后） | 0 | legacy 31、Health 107、Context 53、Intervention 48、**Companion 75**；合计 **314**；0 失败、0 取消、0 跳过 |
| 4 | `npm run sim:companion` | 0 | 合成仿真跑完 200 分钟虚拟时间；不变量全部成立 |
| 5 | `npm run sim:companion -- --json` | 0 | 只输出汇总 JSON，`problems: []` |
| 6 | `npm start` | NOT_RUN | 会开真实窗口，不属于本专项 |
| 7 | `npm run selftest` / `npm run shot` | NOT_RUN | 同上 |
| 8 | `npm audit` | — | 报 2 个高危（锁定的 Electron 37.10.3）。仓库原有状态，当天未处理；2026-12-05 升级后为 0 个，见 §9 |
| 9 | `git commit` / `git push` | — | **没有执行**。所有改动只在工作树里 |

### `npm test` 的逐套结果（终测）

| 套 | 命令 | 条数 | 通过 | 失败 | 取消 | 跳过 | 耗时 |
|---|---|---|---|---|---|---|---|
| 旧桌宠 | `test:legacy` | 31 | 31 | 0 | 0 | 0 | 198 ms |
| Health | `test:health` | 107 | 107 | 0 | 0 | 0 | 654 ms |
| Context | `test:context` | 53 | 53 | 0 | 0 | 0 | 388 ms |
| Intervention | `test:intervention` | 48 | 48 | 0 | 0 | 0 | 695 ms |
| Companion | `test:companion` | 75 | 75 | 0 | 0 | 0 | 767 ms |
| **合计** | | **314** | **314** | **0** | **0** | **0** | |

### `test:companion` 的逐文件结果

| 文件 | 条数 | 覆盖 |
|---|---|---|
| `purity.test.cjs` | 7 | AS01：离线、纯净、确定性、字面量 ASCII |
| `policy-templates.test.cjs` | 10 | 种子与交付包逐字节一致、fail closed、模板白名单、AS06、G46 场景覆盖核对 |
| `scenario-core.test.cjs` | 21 | AS02–AS05、AS07–AS23 |
| `scenario-lifecycle.test.cjs` | 15 | AS25–AS39 |
| `scenario-model.test.cjs` | 3 | AS40–AS42 |
| `boundary.test.cjs` | 9 | 预算 / 冷却 / TTL / 确认超时 / 推迟 / 合并窗口 / 防饥饿的精确边界；720 种排列；两条性质测试 |
| `integration.test.cjs` | 10 | AS24、AS27、AS13、AS43、AS44：**真实 Health Engine + 真实 Context 控制器**（假 OS 适配器）+ 共享写入器 |

## 3. 场景覆盖（G46）

`05-SCENARIO-FIXTURES.json` 的 44 个场景都有可执行断言，由 `policy-templates.test.cjs` 里的一条测试自行核对（扫描所有测试文件里的 `[ASnn]` 标记，缺一个就失败）。

| 场景 | 验收 | 测试文件 |
|---|---|---|
| AS01 | CA01 | purity |
| AS02 AS03 AS04 AS05 | CA02–CA05 | scenario-core |
| AS06 | CA06 | policy-templates |
| AS07 AS08 AS09 AS10 AS11 AS12 AS13 AS14 AS15 AS16 AS17 AS18 AS19 AS20 AS21 AS22 AS23 | CA07–CA23 | scenario-core |
| AS24 | CA24 | integration |
| AS25 AS26 AS27 AS28 AS29 AS30 AS31 AS32 AS33 AS34 AS35 AS36 AS37 AS38 AS39 | CA25–CA39 | scenario-lifecycle（AS27 另有 integration） |
| AS40 AS41 AS42 | CA40–CA42 | scenario-model |
| AS43 AS44 | CA43–CA44 | integration |
| AS13 | CA13 | scenario-core + integration（真实日历规则） |

## 4. 测试过程中抓到并修掉的真实缺陷

这些都先由测试暴露、再修复，并保留为回归断言：

| # | 缺陷 | 被哪条测试抓到 | 修法 |
|---|---|---|---|
| 1 | 防饥饿的首见时间每拍都被清空：规划器返回 `firstSeen`，状态机读 `first_seen`，10 分钟越级从未生效 | AS15 | 统一字段名 |
| 2 | 合法的模型建议被采纳前，同一拍又发起下一次请求，形成微任务死循环（测试挂起） | AS40 | 有可用建议时不再请求 |
| 3 | 模型出错或超时后，下一拍对同一束候选重新请求，违反「不重试」 | AS40 | 同一束候选只问一次 |
| 4 | 硬门闩关闭时未作废未决的模型请求 | AS41 | 关门即作废；请求未发出就作废时不调用模型 |
| 5 | 饮水作为附加项时主文案选错（选成了「相关休息」） | AS19 | 附加的饮水不参与主文案匹配 |
| 6 | 令牌对不上号的确认没有撤回当前预留 | AS21、性质测试 | 两个令牌都撤回 |
| 7 | 被丢弃的事件也返回新的状态对象，违反「同一引用」约定 | AS01 | 没有状态变化时返回原引用 |
| 8 | 用户确认行为后介入没有收尾，回执也没有自动关联介入 | 冒烟 | 回执关联当前介入并收尾为 CONFIRMED |
| 9 | 计时结束后视图仍显示邀请文案 | 冒烟 | 换成「计时结束」 |
| 10 | 同一 `action_id` 的重试被误报为「未被提议的行动」 | AS33 | 控制器本地幂等 |

## 5. 实际源码变更

### 新增（未跟踪）

| 路径 | 行数 | 说明 |
|---|---|---|
| `src/companion/policy.cjs` | 160 | 策略校验与覆盖值解析 |
| `src/companion/admission.cjs` | 233 | 上下文闸门与候选准入 |
| `src/companion/merge.cjs` | 135 | 全序排序与合并 |
| `src/companion/planner.cjs` | 86 | 机会规划 |
| `src/companion/budget.cjs` | 64 | 冷却与滚动预算 |
| `src/companion/reducer.cjs` | 719 | 纯状态机 |
| `src/companion/templates.cjs` | 259 | 模板、计时选项、确认表、视图 |
| `src/companion/preferences.cjs` | 121 | 偏好校验与解析 |
| `src/companion/feedback.cjs` | 72 | 反馈与建议 |
| `src/companion/model-advice.cjs` | 114 | 模型建议的请求与校验 |
| `src/companion/bridge.cjs` | 229 | 共享事件写入器与端口适配器 |
| `src/companion/controller.cjs` | 791 | 控制器 |
| `src/companion/index.cjs` | 55 | 公开接口与种子载入 |
| `src/companion/adapters/fake-presenter.cjs` | 105 | 合成呈现层 |
| `src/companion/adapters/fake-model.cjs` | 68 | 合成模型端口 |
| `src/companion/adapters/memory-preferences.cjs` | 46 | 内存偏好端口 |
| `src/companion/data/scheduler-policy.json` | 12 | 与交付包 `03` 逐字节一致（sha256 `6d78c064…1d0d`） |
| `src/companion/data/templates.json` | 28 | 14 条文案与禁用词表 |
| `test/companion/*.cjs`（8 个） | 2,783 | 装置 + 7 个测试文件 |
| `test/companion/fixtures/scenarios.json` | 536 | 与交付包 `05` 逐字节一致（sha256 `56abe06f…2534`） |
| `scripts/companion-sim.cjs` | 165 | 合成仿真 |
| `docs/vibehealth/phase04/*.md`（5 个）+ `package/`（8 个）+ `first-increment/`（4 个，2026-12-05 已退役删除） | — | 文档 |
| `work/active/T-010-companion-agent/`（2 个） | — | 任务记录与决策记录 |

### 修改（已跟踪文件）

```
文件                                增    删
README.md                             9     2
docs/vibehealth/phase01/DECISIONS.md  18     2
package.json                          4     1
project/state.yaml                    1     1
tools/make-sheets.js                  5     0
```

（`git diff --numstat` 的实测值。）

其中 `tools/make-sheets.js` 的 5 行是上一个任务（T-009）留下的安全加固，不是本任务写的，原样保留。

`package.json` 的变化只有 `scripts`：`test` 在原有四套之后追加 `npm run test:companion`，另加 `test:companion` 与 `sim:companion`。原有的 `test:legacy`、`test:health`、`test:context`、`test:intervention`、`start`、`shot`、`selftest` 一个都没动。（2026-12-05：`test:intervention` 已随首个增量移除，`test` 现为 legacy + health + context + companion 四项；`devDependencies.electron` 升到 45.6.1。见 §9。）

### 没有改的

`electron/`、`src/scheduler.cjs` 及桌宠 UI、`src/health/`、`src/context/`、`src/intervention/`、`test/intervention/`、`test/health/`、`test/context/`、旧测试、`package-lock.json`、`tools/build-font.cjs`。T-009 的记录只追加了「被取代」的说明。

（2026-12-05：`src/intervention/` 与 `test/intervention/` 已按指令退役删除，`package-lock.json` 随 Electron 升级由 npm 重新生成；其余各项仍然没有动。见 §9。）

### 数据文件的哈希

| 文件 | sha256 |
|---|---|
| `src/companion/data/scheduler-policy.json` | `6d78c0644819393e71c32e1ed1ad56a0efdd911155842ad5bf7b91457bba1d0d` |
| `test/companion/fixtures/scenarios.json` | `56abe06fd95259732b79a4dec284dd5479e6fdec7a1d310daee2f97d29ca2534` |
| `src/companion/data/templates.json` | `a74a644042ef5e6ace06f380dbe547650ce35242d4b90d50213f77a00a650846` |
| `src/companion/controller.cjs` | `278d8b86385aa937797c49d7d178743b31d6a13a34481196115803dec7da2e2d` |
| `src/companion/reducer.cjs` | `9925b484f6acb08c6b3a40e5cdd589e7120e2a0eb67f9094b6751f6c6d13da1d` |
| `src/companion/bridge.cjs` | `00586fe070ea2adad02febaa80a7e042173346e386d0f148403907d9791dd47f` |

前两个由测试钉住（改动即失败）。工作树里的行尾由 `core.autocrlf=true` 归一，哈希对应 LF 字节。

## 6. 真实与合成的区分

| 结论 | 证据类型 | 能不能外推到真实平台 |
|---|---|---|
| 调度逻辑、边界、不变量 | 合成（假端口、虚拟时间） | 只证明逻辑 |
| 上游接口接得上、序号链连续、零回绝 | **引擎级**（真实 Health + 真实 Context 控制器 + 假 OS 适配器） | 证明仓库里的真实代码能对接；不证明真实 OS 信号 |
| release 审核门禁 | **引擎级**（真实 release 注册表） | 同上 |
| 「OFFERED 只在展示之后」 | 合成呈现层 | **不能**外推：真实界面的可见确认还没有实现 |
| 模型建议 | 合成端口 | **不能**外推：不代表真实模型功能 |

## 7. 没有跑的（截至 2026-12-04）

- `npm start`、`npm run selftest`、`npm run shot`：会开真实窗口。（`selftest` 与 `shot` 在 2026-12-05 围绕 Electron 升级跑了，见 §9；`npm start` 仍然没有跑。）
- 任何真实操作系统探测、真实界面、真实模型。（隔离探测在 2026-12-05 跑过，见 §9；真实界面与真实模型仍然没有。）
- macOS、Linux。
- 可用性测试、医学审核、隐私验收。

## 8. 复现（2026-12-04 终测时）

```bash
npm run test:companion     # 退出码 0，75 条
npm test                   # 当时是 314 条；2026-12-05 起是 266 条
npm run sim:companion      # 退出码 0，末行「不变量：全部成立」
```

`node:test` 的耗时随机器变化；条数与退出码是可复现的。

## 9. 2026-12-05 收尾（T-011）

动工前的保全：HEAD 仍是 `51e3d35`（`main`）。工作树快照在 `.baseline/phase04-closeout-2026-12-04/`：`tracked.patch`（sha256 `034ebbcac85c06d270aebfad8f1c40d84886f58c445b681e7492f29b07e25521`）、`untracked-before.tar.gz`（`d732fd106597949e257f6189fb76d2248bd527cdc1b06c18fdb894d5fc82fa50`）。被删除的 20 个文件另存为 `retired-intervention.tar.gz`（`307c5c0b2f66e3f38789f6618c66428259a4d93964d5c978eaf1c4d8da6049a3`），逐文件哈希在同目录。这些都在 `.git/info/exclude` 里，只在本机。

### 命令与退出码

退出码只在留存了输出的时候填写；「未留存」表示当时只记了结果，没有记退出码。

| # | 命令 | 退出码 | 结果 |
|---|---|---|---|
| 1 | `npm run selftest`（Electron 37.10.3，升级前） | 未留存 | **未通过**。`ok: false`，第 18 项停下：`panel card is not 8px above the lying figure: 9.08331298828125`（`electron/main.cjs:1029`） |
| 2 | `npm run shot`（37.10.3） | 未留存 | 四张截图，作为升级前的对照 |
| 3 | 删除 `src/intervention/`、`test/intervention/`、`first-increment/` 之后跑 `npm test` | 0 | 31 + 107 + 53 + 75 = **266**，0 失败、0 取消、0 跳过 |
| 4 | `npm install --save-dev --save-exact electron@45.6.1`（`ELECTRON_MIRROR` 指向 npmmirror） | 未留存 | added 2、removed 59、changed 11；audited 14 packages；found 0 vulnerabilities。`package-lock.json` 重新生成，共 13 个条目，都带 integrity |
| 5 | 第一次加载 `electron`（下载二进制） | 未留存 | `electron-v45.6.1-win32-x64.zip` 的 sha256 `e7677a96d51a3c6f4eb6b3d9fc68600f50720e31b9d9ce2f5afab1bbe091348d`，独立算过，与包内 `checksums.json` 的条目一致 |
| 6 | `npm run selftest`（45.6.1）连跑三次 | 0 / 0 / 0 | 三次都 `ok: true`，各 23 条记录 |
| 7 | `npm run shot`（45.6.1） | 未留存 | 四张截图 |
| 8 | 像素对照（临时脚本 `imgdiff.cjs`，用 Electron 自带的 `nativeImage`；在 `.baseline/` 里，不入库） | 0 | 见下一张表 |
| 9 | `npx electron scripts/context-probe.cjs`（空跑） | 0 | 只打印用法，不采样 |
| 10 | `npx electron scripts/context-probe.cjs --opt-in`，两段 | 外部结束 | 70 秒与 596 秒。原始输出的摘要在 `docs/vibehealth/phase03/PLATFORM-VALIDATION.md` |
| 11 | `npm audit` | 0 | 0 vulnerabilities |
| 12 | `npm prune` | 0 | 清掉升级留下的过期包 |
| 13 | 收尾后的 `npm test` | 0 | legacy 31（238ms）、Health 107（760ms）、Context 53（354ms）、Companion 75（860ms）；合计 **266**，0 失败、0 取消、0 跳过 |
| 14 | 收尾后的 `npm run sim:companion` | 0 | 末行「不变量：全部成立」 |
| 15 | `git commit` / `git push` | — | **没有执行**。所有改动只在工作树里 |

收尾后核对过工作树：没有暂存、提交或 stash，HEAD 仍是 `51e3d35`。受保护路径（`electron/`、`src/scheduler.cjs`、桌宠 UI、`src/health`、`src/context`、`src/companion`、`scripts/context-probe.cjs` 等）没有任何文件在动工之后被改过；`tools/make-sheets.js` 的 5 行是 T-009 留下的既有修改，原样未动。`test/companion/` 下只有 `integration.test.cjs` 的 AS44 断言改过。

### 升级前后的对照

| 项 | Electron 37.10.3 | Electron 45.6.1 |
|---|---|---|
| `selftest` | `ok: false`，18 条记录。`side:left gap:9`；「面板卡片离躺姿 9.08px」，不是 8px | `ok: true`，23 条记录。`side:left gap:8`；`side:above gap:8.083` |
| `preview-prompt` | 基准 | **逐像素相同** |
| `preview-settings` | 基准 | **逐像素相同** |
| `preview-shot` | 1449×1196 | 1449×1196。0.413% 的像素有 8 以上的通道差，全部落在精灵图的包围盒 `[110, 237, 1344, 530]` 里；通道绝对差的均值 0.1687。最可能是动画帧或抗锯齿，没有逐帧核对 |
| `preview-panel` | 720×624 | 481×418。内容相同，像素密度不同（1.5 倍对 1 倍）。`capturePage` 只用于诊断截图；原因没有查 |

对照脚本先拿同一张图和自己比，差异为 0。

自检在 37.10.3 上的失败不是这次改动引入的：T-009、T-010 都没有跑过自检，第一次跑就是在这台 150% 缩放的机器上、升级之前。它在 45.6.1 上不再出现，原因同样没有追——这里只记「37 上失败、45 上通过」。

### Electron 38–45 里与本项目有关的破坏性变更

- **45.0**：沙箱化的 preload 里没有 `Buffer`、`setImmediate` 这些 Node 垫片，`require` 只能加载 `electron` 模块。`electron/preload.cjs` 只用 `require('electron')`、`contextBridge` 和 `ipcRenderer` 的实例方法，不受影响。
- **44.0**：不再发布 32 位 Windows 版本（43 是最后一条支持 32 位的线，支持到 2027 年 1 月）。npm 包不在 postinstall 时下载了，改为第一次加载时下载，并按包里的 `checksums.json` 校验——读过 `node_modules/electron` 的入口与安装脚本、`@electron/get` 的下载与校验代码核对。
- **44.0**：移除 macOS 的 `openAsHidden`（本项目只传 `openAtLogin`）；macOS 最低版本从 12 提到 13。
- `electron` 包要求 Node 22.12 以上。Windows 的最低版本没有变。
- 应用用到的 Electron API（透明、无框、沙箱的 `BrowserWindow`，`ipcMain`，`screen`，`nativeImage`，`Tray`，`Menu`，`app.*`，`webContents.executeJavaScript`）在 38–45 的破坏性变更里没有别的命中。依据是公开的变更说明，不是逐个 API 的实测。

### 这一轮仍然没有做的

- `npm start` 没有跑。
- 没有抓包：probe「不联网」仍然只是代码审查的结论。
- 没有锁屏、休眠或改时区；锁屏与休眠的实机证据仍然缺。
- 没有追自检在 37.10.3 上失败的原因，也没有追面板截图尺寸变化的原因。
- macOS、Linux、其它 Windows 版本都没有跑。

### 复现（收尾后）

```bash
npm test                   # 退出码 0，266 条
npm run test:companion     # 退出码 0，75 条
npm run sim:companion      # 退出码 0，末行「不变量：全部成立」
npm audit                  # 0 个公告
npm run selftest           # 开真实窗口；本机三次都 ok: true
```
