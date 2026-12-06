# 基线审计与范围冻结（REL-00）

审计时刻：2026-12-05T14:57:53Z（任务入口）。任务：T-015。这份记录描述的是**本任务开始之前**工程是什么样，以及本任务据此把 MVP 范围定在了哪里。

## 1. 入口时的本地状态

- 分支 `main`。`HEAD` 与 `origin/main` 是同一个提交 `51e3d35`，**但工作区远在这个提交之前**：有 14 个已跟踪文件带着未提交的修改，另有 16 项未跟踪的文件和目录。
- 这些未提交的内容是其他任务（T-009 到 T-014）的工作，本任务开始时它们都还没有提交。本任务动工期间对它们一律不提交、不推送、不暂存、不回退；到 2026-12-06 收尾，产品负责人指示后，整棵工作区（含这些成果）作为一个快照提交 `52aa44b` 放到了独立分支 `release/v0.1.0`（同日更晚，`main` 按产品负责人的指示快进到了同一个提交；`WINDOWS-QA.md` 的 WIN42）。
- 入口时给 390 个文件记了 SHA256（`.baseline/` 下，不进仓库），任务结束时再对照一次，结果见第 6 节。

入口时已修改的已跟踪文件（14 个）：

```
README.md
docs/vibehealth/phase01/DECISIONS.md
docs/vibehealth/phase03/ACCEPTANCE.md
docs/vibehealth/phase03/CAPABILITY-MATRIX.md
docs/vibehealth/phase03/PLATFORM-VALIDATION.md
electron/main.cjs
electron/preload.cjs
package-lock.json
package.json
project/state.yaml
src/panel.css
src/panel.html
src/panel.js
tools/make-sheets.js
```

入口时未跟踪的内容：`app/`、`design/`、`docs/vibehealth/phase04/`、`docs/vibehealth/phase05/`、`electron/app-preload.cjs`、`electron/selftest-app.cjs`、`scripts/companion-sim.cjs`、`src/companion/`、`test/app/`、`test/companion/`、`work/active/T-009` 到 `T-014`。

## 2. 入口时的测试状态

| 运行 | 结果 |
|---|---|
| `npm test` | 退出码 0，316 通过 |
| `npm run selftest` | `ok`，47 条 |
| `npm run selftest:legacy` | `ok`，25 条 |

原始输出：`evidence/regression/npm-test-before-hardening.txt`、`selftest-result-before-hardening.json`、`selftest-legacy-result-before-hardening.json`。

## 3. 对照任务包列的六个阻塞项

| 阻塞项 | 入口时的实际情况 | 本任务的处理 |
|---|---|---|
| Electron 版本 | 公开 main 是 37.10.3，已停止支持。但本地工作区的 `package.json` 已经是 45.6.1（PC-14 做的） | 不重复升级，只核实、补审查、跑回归（T-015 决策 2） |
| Windows 安装包 | 没有打包脚本，没有 electron-builder | 建立 NSIS x64 打包与两项核对 |
| 实机测试 | 没有针对安装包的测试 | 见 `WINDOWS-QA.md` |
| 安全与依赖审查 | 没有 Electron 安全清单的对照；旧通道的 IPC 没有发送方校验；三页没有 CSP；权限请求用的是「全部自动批准」的默认行为 | 见 `ELECTRON-SECURITY-REVIEW.md` |
| 许可证与资产权益 | 仓库公开、没有许可证、没有任何 Release 或标签；角色立绘与图标没有权益记录 | 建了 `LICENSE-DECISION.md`、`THIRD-PARTY-NOTICES.md`，决定权留给产品负责人 |
| 草稿 Release | 没有 | 2026-12-06 按产品负责人的指示建成草稿预发布（标签 `v0.1.0`，没有发布）：`WINDOWS-QA.md` 的 WIN42 |

## 4. 接入了什么，没接入什么

**运行核心**是 Legacy Scheduler（`src/scheduler.cjs`）。它从入口起就是运行时唯一在用的调度逻辑，本任务没有重写它，也没有改动它。

**接入了启动路径的界面**（都在安装包里，都在打包版自检里跑过）：

| 界面 | 文件 | 说明 |
|---|---|---|
| 桌宠 | `src/pet.html`、`src/pet.js`、`src/pet.css`、`src/sprite.js`、`src/poses/` | 主入口 |
| 快速面板 | `src/panel.html`、`src/panel.js`、`src/panel.css` | 右键桌宠时出现 |
| 主窗口 | `app/`（`app.html`、`app.js`、`views.js`、`routes.cjs` 等） | T-013 接入；今日、科学依据、设置三页 |
| 旧设置窗口 | `src/settings.html`、`src/settings.js`、`src/settings.css` | 只在主窗口打不开时兜底 |

**没有接入的三套引擎**：Health（`src/health/`）、Context（`src/context/`）、Companion（`src/companion/`）。它们只在测试里运行，不在安装包里。安装版主窗口自己的快照里写得很清楚（`evidence/qa/05-settings-update-result.json`）：

```
"engines": {
  "health":    { "status": "NOT_INTEGRATED", "clinicalReview": "clinical_review_pending" },
  "context":   { "status": "NOT_CONNECTED", "deviceState": "UNKNOWN" },
  "companion": { "status": "NOT_IMPLEMENTED" }
}
```

## 5. MVP 范围冻结

**范围里**：Windows 10/11 x64 的 NSIS 安装包；桌宠、快速面板、主窗口三页；护眼、起身、喝水、睡前四类提醒与安静模式；托盘；设置的本地保存；旧版数据迁移；开机启动；卸载保留数据。

**范围外**（产品负责人明确不做）：LLM、自动更新、云端服务、摄像头、可穿戴设备、Coding Agent 集成、MSI、macOS；也没有为架构完整而重写调度引擎。Health、Context、Companion 不接入。

## 6. 本任务对入口基线的改动

任务结束时把当前工作区与入口时的 390 个文件逐个对照（`evidence/baseline-compare.txt`）：

- **378 个文件内容未变，0 个丢失。**
- **12 个文件有改动**，全部在本任务声明的范围里：

| 文件 | 改了什么 |
|---|---|
| `README.md` | 测试一节的命令与数量；新增「打包」一节与发布文档的链接。同一文件里 Companion 的说明、Node 版本要求与 Electron 下载说明是其他任务更早的未提交改动，不是本任务写的 |
| `project/state.yaml` | 恢复焦点指向 T-015，日期 |
| `electron/main.cjs` | 拒绝导航、新窗口与 webview；权限一律拒绝；旧通道按窗口来源校验；状态的读取、原子写入、损坏留底与重启收口；安装版拒绝开发期模式；沿用旧版数据；应用标识；自检产物位置 |
| `electron/selftest-app.cjs` | 新增 `release-hardening` 与 `release-ipc` 两组检查；产物路径 |
| `app/app.html` | 设置页加了一段说明：这是提醒工具，不是医疗器械；默认值未经医学审核 |
| `src/pet.html`、`src/panel.html`、`src/settings.html` | 各加一条 CSP |
| `package.json` | `author`；打包与核对脚本；`electron-builder` 开发依赖；`build` 配置 |
| `package-lock.json` | electron-builder 及其依赖 |
| `test/companion/integration.test.cjs` | AS44 的一处断言：开发依赖从「只有 Electron」改为「Electron 与 electron-builder」（T-015 决策 6，产品负责人可以否决） |
| `tools/make-sheets.js` | **唯一动过的受保护文件**，依据是产品负责人 2026-12-06 的直接指示（T-015 决策 23）：一次性精灵图工具里，`fileUrl` 只接受项目目录里面的路径，`savePng` 只接受纯文件名，选姿态名改为从写死的姿态表里选，一个与环境变量同名的循环变量改名。合法输入上的行为不变。同一文件里 T-009 留下的 5 行 `NORM_FILE` 校验原样保留 |

- **新增的 195 个文件**全部是本任务新建的：两个工作流、法务与隐私文档、发布文档与证据（154 个）、`release/` 与 `test/release/`、`electron/ipc-policy.cjs`、`electron/state-store.cjs`、任务记录。清单在对照文件里逐个列出。
- **受保护的路径只动过一个文件。** `task.yaml` 的 68 项 `protected_paths` 覆盖入口基线里的 374 个文件：经产品负责人直接指示改动 1 个（上表的 `tools/make-sheets.js`），未经指示的改动 0 个，丢失 0 个，下面新增 0 个。其他任务的文件、`src/health|context|companion`、`src/scheduler.cjs`、桌宠的姿态图与文案、字体、`tools/` 下的其余文件、`test/app`、`test/health`、`test/context` 都与入口时逐字节相同。
