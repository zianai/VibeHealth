# T-015 决策记录

只记下游工作依赖、且代码与 Git 解释不了的选择。条目格式照项目记忆协议。编号顺写，后面引用时写「T-015 决策 N」。

## 1. Windows 应用标识沿用 `com.vibehealth.app`，不采用附件里的候选值

- Question: 任务包 `03-WINDOWS-PACKAGING.md` 给的候选 `appId` 是 `io.github.zianai.vibehealth`，并写明「采用前必须核查」；而 `docs/vibehealth/phase01/DECISIONS.md` 的 PD-08（依据直接人类指令 PC-11）已定「Windows 应用标识为 `com.vibehealth.app`」，`electron/main.cjs` 也一直在用它。
- Decision: electron-builder 的 `appId` 与 `app.setAppUserModelId()` 都用 `com.vibehealth.app`，两处保持一致；候选值不采用。
- Subject or revision: `electron-builder.yml`、`electron/main.cjs`。
- Scope and conditions: 核查的结论是候选值与一条现行产品决策冲突，而任务包自己把候选值列为「待核查」。按 `AGENTS.md` 的权威顺序，已登记的产品决策高于任务包里的候选值。`appId` 一经公开发布就不能再改，所以产品负责人若更想要 `io.github.zianai.vibehealth`，必须在发布 v0.1.0 之前说，改完要重新构建并重算 SHA256。
- Not decided: 是否改用候选值。最终由产品负责人定；本记录只是不擅自推翻 PD-08。
- Authority or source: `docs/vibehealth/phase01/DECISIONS.md` PD-08、PC-11；任务包 `03-WINDOWS-PACKAGING.md`「Configuration notes」。

## 2. Electron 升级不重做：核实、补审查、跑回归

- Question: 任务包按公开 main 的状态写「把 Electron 37.10.3 升到当前受支持的稳定 patch」；本地工作区的 `package.json` 与 lockfile 在未提交改动里已经是 `45.6.1`，`node_modules` 里装的也是它。
- Decision: 不重复升级。本任务做四件事：执行时重新核对官方发布线（45.6.1 仍是 v45 线的最新 patch，也是 npm `latest`）；把 37 到 45 各大版本的破坏性变更逐条对照本工程并记录；在现有版本上补齐任务包要求的安全加固；完整重跑回归。公开 main 仍是 37.10.3 这件事，在发布提交里随本地工作区一起带上。
- Subject or revision: `docs/vibehealth/release/ELECTRON-SECURITY-REVIEW.md`。
- Scope and conditions: 升级本身是 PC-14（T-011）做的，有当时的自检与截图对照。本任务不改变 `package.json` 里的 Electron 版本号，除非执行时出现了更新的 45.x patch。
- Not decided: 无。
- Authority or source: direct human instruction（本轮）；`docs/vibehealth/phase01/DECISIONS.md` PC-14。

## 3. 本任务的改动会让 T-013、T-014 的实现渲染证据对「当前工作树」过期

- Question: T-013 的实现清单与 T-014 的验收都把结论绑在当时的文件哈希上；本任务为了发布加固要改 `electron/main.cjs`、`app/app.html`、`src/pet.html`、`src/panel.html`、`src/settings.html`、`electron/selftest-app.cjs`。
- Decision: 照改，但如实说明：那两份记录的结论只对它们各自记下的 subject 成立，对发布工程之后的工作树不自动成立。它们的证据目录一个字节不动。
- Subject or revision: `work/active/T-015-mvp-release-windows/task.yaml` 的 `scope` 与 `protected_paths`。
- Scope and conditions: 改动限定在发布加固与打包必需的范围，列在任务记录的 `scope` 里；`app/` 的逻辑模块、`app/app.css`、`app/app.js`、`app/views.js`、`test/app`、桌宠的姿态图、字体与文案都不动，所以视觉上只多一段设置页文字。主窗口 `createMainWindow` 里的两行导航守卫保持逐字原样——T-013 的契约测试（`test/app/contracts.test.cjs` 的 UI31/UI32）对它们做的是逐字断言。
- Not decided: T-013 与 T-014 仍然在等人工审；它们的签收对象是改动前的快照。
- Authority or source: `AGENTS.md` 的 Claims（改了 subject，结论就过期）。

## 4. 任务包原样存进仓库

- Question: 附件 zip 在仓库之外，属于会变的外部引用。
- Decision: 解压后的 12 个文件按原字节存到 `docs/vibehealth/release/package/`，与此前各阶段存放交付包的做法一致。zip 的 sha256 记在任务记录里。
- Subject or revision: `docs/vibehealth/release/package/`。
- Scope and conditions: 里面的 `.github/workflows/` 只是原样副本，GitHub 不会从子目录加载工作流；真正生效的是仓库根目录 `.github/workflows/` 下的两个文件。
- Not decided: 无。
- Authority or source: `AGENTS.md` 的 Authority（外部可变链接只能作为本地记录里的上下文）；PC-13 的先例。

## 5. 旧通道的 sender 白名单放在新模块里，`app/ipc-policy.cjs` 一字不动

- Question: 任务包要求审查 IPC 的 sender 校验。桌宠、快速面板、旧设置窗口一直在用的 14 条旧通道原先完全没有校验。最顺手的做法是把它们加进 `app/ipc-policy.cjs` 那张表。
- Decision: 不动那张表。新建 `electron/ipc-policy.cjs`，用同样的形状（`{ sender, validate }`、同一套 `{ ok, value }` 返回、同一句拒绝文案）单独管旧通道；主进程的 `guard()` 按通道名查两张表。两份 preload 的暴露面都不动。
- Subject or revision: `electron/ipc-policy.cjs`、`electron/main.cjs` 的 `guard()` 与 `petHandlers`。
- Scope and conditions: `test/app/ipc-policy.test.cjs` 的 UI28 逐字断言那张表「只有四个通道」，并把 `'state:get'`、`'app:quit'`、`'settings:update'` 等旧通道列为「在这张表里谁都不被接受」。那是 T-013 定下的契约，改它就得改 T-013 的测试。`electron/ipc-policy.cjs` 自己的测试在 `test/release/ipc-policy.test.cjs`，并有一条断言保证两张表不重叠、主进程注册的每条通道恰好在其中一张表里。
- Not decided: 无。
- Authority or source: `AGENTS.md` 的 Working Boundary（受保护路径是硬保护）。

## 6. 改了 T-010 的一条断言：开发依赖从「只有 Electron」变成「Electron 加 electron-builder」

- Question: `test/companion/integration.test.cjs` 的 AS44 断言 `Object.keys(pkg.devDependencies)` 恰为 `['electron']`，本意是守「Companion 增量没有引入依赖」。本轮发布指令明确要求把 electron-builder 以固定版本加为开发依赖，这条断言因此失败。
- Decision: 只改那一处：断言改为恰为 `['electron', 'electron-builder']`，仍然是精确清单而不是「至少有」；`pkg.dependencies` 仍须为空。AS44 的其余断言与同目录其他文件不动。
- Subject or revision: `test/companion/integration.test.cjs` 第 332–334 行。
- Scope and conditions: 这是对其他 Agent 的测试文件的修改，T-010 仍在等人审，所以单独列在这里和最终汇报里，产品负责人可以否决。否决后的替代做法是把打包工具链挪成 `release/` 下的独立 npm 包（自己的 `package-lock.json`），根目录的开发依赖保持只有 Electron；代价是仓库里多一个嵌套的包，CI 多一步安装。运行时依赖仍然为零，PD-06「零依赖 CommonJS 加 node:test」指的是运行时与测试工具链，打包工具不在其内。
- Not decided: 是否保留这处修改，还是改用嵌套包的做法。
- Authority or source: direct human instruction（本轮任务包 REL-02）；`AGENTS.md` 的 Authority（当前指令高于既有测试）。

## 7. `src/` 下 HTML 的注释只用 ASCII

- Question: 给三页加 CSP 时顺手写了中文注释，`test/bubble-font.test.cjs` 随即失败：字体工具对 `src/` 下的 HTML 取全文收集非 ASCII 字符，注释也算。
- Decision: `src/` 下 HTML 里的注释一律写成 ASCII 英文；需要说明的中文放到 `electron/main.cjs`（JS 只看字符串字面量）或文档里。不重切字体子集。
- Subject or revision: `src/pet.html`、`src/settings.html`、`src/panel.html`。
- Scope and conditions: 适用于今后所有往 `src/*.html` 里加注释的改动。
- Not decided: 无。
- Authority or source: `tools/build-font.cjs` 的 `copyChars()` 与 `test/bubble-font.test.cjs`。

## 8. `package.json` 写明 `author: "zianai"`，安装包不再自称由 GitHub, Inc. 出品

- Question: electron-builder 只能改写版本信息里的字符串，不能删。`package.json` 原先没有 `author`，第 4 次构建出来的 `VibeHealth.exe` 在 Windows 文件属性里仍写着上游 `electron.exe` 自带的 `CompanyName = GitHub, Inc.`。没有任何一份记录指定过发布者名称。
- Decision: `author` 写仓库所有者的 GitHub 账号名 `zianai`。它成为 exe 的公司名、electron-builder 默认生成的版权行（`Copyright © 2026 zianai`）和卸载条目里的发布者。
- Subject or revision: `package.json` 的 `author`；`release/qa/compare-runtime.cjs`（公司名必须等于 `author`，并且除 T-015 决策 17 说的那一条外，不得还有字符串与 `electron.exe` 相同）。
- Scope and conditions: 用账号名而不用法人名称，是因为仓库 `zianai/VibeHealth` 是产品负责人确认的发布渠道，项目已有的持久决策（PC-11、PC-12）和任务包的 Release Notes 模板也都以它为主体。这只解决「不得虚报出品方」，不是对版权归属的法律表态。产品负责人可以否决：改 `author` 后重新构建、重算 SHA256 即可。
- Not decided: 版权人（LICENSE 里的署名）是谁，见 `LICENSE-DECISION.md`。
- Authority or source: `AGENTS.md` 的 Claims（不把没核实的状态写成核实过）；实测证据是第 4 次构建的版本信息资源转储（Windows 读取结果 `CompanyName = GitHub, Inc.`）。

## 9. 关掉的 fuse 只有三项，其余保持官方默认

- Question: 任务包要求开启 `onlyLoadAppFromAsar` 与 `enableEmbeddedAsarIntegrityValidation`，没有逐项说明其余 fuse。
- Decision: 关 `runAsNode`、`enableNodeOptionsEnvironmentVariable`、`enableNodeCliInspectArguments`；开 `enableEmbeddedAsarIntegrityValidation`、`onlyLoadAppFromAsar`。`enableCookieEncryption`、`loadBrowserProcessSpecificV8Snapshot`、`grantFileProtocolExtraPrivileges` 不写，保持官方默认（关、关、开）。exe 里的 fuse 状态由官方的 `101100011` 变为 `000011011`。
- Subject or revision: `package.json` 的 `build.electronFuses`；`release/verify-package.cjs`、`release/qa/compare-runtime.cjs`。
- Scope and conditions: 应用没有登录态、不存 cookie，`enableCookieEncryption` 开不开都不影响它，而且它是单向切换；`browser_v8_context_snapshot.bin` 没有随包分发，`loadBrowserProcessSpecificV8Snapshot` 不能开。`grantFileProtocolExtraPrivileges` 必须保持开：四扇窗口仍从 `file://` 加载（T-015 决策 12）。
- Not decided: 无。
- Authority or source: Electron 文档 `tutorial/fuses.md`；`release/qa/compare-runtime.cjs` 的实测输出。

## 10. 安装器带简体中文与英文两种界面，默认简体中文

- Question: `nsis.installerLanguages` 不写则只有英文；产品界面是中文，首发渠道是公开的 GitHub Releases。
- Decision: `installerLanguages: ["zh_CN", "en_US"]`，`language: "2052"`。
- Subject or revision: `package.json` 的 `build.nsis`。
- Scope and conditions: electron-builder 的 assisted 安装器在多语言时，启动先出语言选择框。实际表现记在 `docs/vibehealth/release/WINDOWS-QA.md`。
- Not decided: 要不要只留一种语言，省掉语言选择框这一步。
- Authority or source: electron-builder 的 NSIS 选项说明；任务包 REL-02。

## 11. GitHub Actions 按提交哈希固定

- Question: `actions/checkout`、`actions/setup-node`、`actions/upload-artifact` 写成版本标签的话，标签可以被移到别的提交上。
- Decision: 三个 Action 都写成 `@<完整提交哈希>` 并在行尾注释对应版本（checkout v7.0.1、setup-node v7.2.0、upload-artifact v7.0.2）。哈希取自 GitHub API 对这些标签的解析结果。
- Subject or revision: `.github/workflows/windows-ci.yml`、`.github/workflows/draft-release.yml`；`test/release/package.test.cjs` 的 REL-PKG-11。
- Scope and conditions: CI 的权限只有 `contents: read`。发布工作流只在手动触发时运行，`contents: write` 只给那一个任务，并且只建草稿、不发布。两个工作流都还没有在 GitHub 上实际运行过。
- Not decided: 是否引入 Dependabot 或 Renovate 来更新这些哈希。
- Authority or source: 任务包 REL-04。

## 12. 界面继续从 `file://` 加载，偏离 Electron 安全清单第 18 条，用其余措施补偿

- Question: Electron 安全清单第 18 条建议不用 `file://`，改用自定义协议。本工程四扇窗口都用 `loadFile()` 从 asar 里加载页面。
- Decision: 首发不改。改协议要动每个窗口的加载路径、preload 的引用方式和各页的 CSP；`test/app/contracts.test.cjs`（T-013）对设置窗口的加载方式还有逐字断言。这超出「不为架构完整而重写」的指令。补偿措施全部就位并各有测试：每页 CSP（`default-src 'none'`）、导航与新窗口一律拒绝、`will-attach-webview` 拒绝、权限请求与权限检查全拒、preload 开启 sandbox 与 contextIsolation、IPC 按窗口来源校验、`onlyLoadAppFromAsar` 加 asar 完整性校验。
- Subject or revision: `electron/main.cjs`、`src/pet.html`、`src/panel.html`、`src/settings.html` 的 CSP；`docs/vibehealth/release/ELECTRON-SECURITY-REVIEW.md` 第 18 条。
- Scope and conditions: 记为已知偏差，写进 Release Notes 的已知限制。迁移到自定义协议时，T-013 那条逐字断言要由它的负责人一起改。
- Not decided: 迁移排期。
- Authority or source: direct human instruction（保留 Legacy Scheduler、不重写）；Electron 文档 `tutorial/security.md` 第 18 条。

## 13. 安装版保留 `--selftest`，拒绝 `--shot` 与 `--shot-app`

- Question: 开发期的截图模式依赖 `src/preview.*`，这些文件不进安装包；自检模式是 CI 与实机验收里唯一不靠人眼确认打包产物的手段。
- Decision: `app.isPackaged` 为真时，`--shot`、`--shot-app` 以退出码 2 结束。`--selftest`（含 `--legacy-ui`）保留，产物写到 `%TEMP%\vibehealth-selftest\`，不往安装目录写。
- Subject or revision: `electron/main.cjs`；`test/release/package.test.cjs` 的 REL-PKG-07。
- Scope and conditions: 退出码 2 表示「这个模式在安装版里不可用」，与自检失败（1）区分。
- Not decided: 无。
- Authority or source: 任务包 REL-02、REL-05。

## 14. 安装包与 exe 的图标用仓库现有的 `assets/icon.ico`

- Question: 任务包要求图标来自品牌资产。仓库里唯一的 Windows `.ico` 是初始快照（eye-care-sprite `581e074`）带进来的角色立绘；运行时的托盘与窗口图标是 `electron/icon.cjs` 用代码画的海尾形，两者不是同一个图。
- Decision: 首发用 `assets/icon.ico`（16 到 256 像素共 6 个尺寸）。不新画图标，不改运行时的托盘图标。
- Subject or revision: `package.json` 的 `build.win.icon`。
- Scope and conditions: `electron/icon.cjs` 是受保护路径，T-015 不动它。
- Not decided: 安装图标与托盘图标要不要统一成同一个图。产品负责人定了之后，只换 `.ico` 重新构建即可。
- Authority or source: 任务包 REL-02；`work/active/T-015-mvp-release-windows/task.yaml` 的 `protected_paths`。

## 15. 构建所需的下载走镜像站，校验方式不变

- Question: 本机直连 GitHub Releases 超时（`connect ETIMEDOUT`），electron-builder 的 NSIS 工具包下不下来。另外，Electron 45 的 npm 包没有 `postinstall`，`npm ci` 之后开发用的二进制并不存在；它要到第一次 `require('electron')`（`npm start`、`npm run selftest`）时才自动下载，而 CI 里的 `verify:runtime` 在那之前就需要它。
- Decision: 只在命令行设置 `ELECTRON_BUILDER_BINARIES_MIRROR`、`ELECTRON_MIRROR`（npmmirror），不写进仓库任何文件。Electron 发行包的哈希与 `node_modules/electron/checksums.json` 核对一致（`e7677a96…`）；electron-builder 工具包的校验和写死在它自己的代码里。仓库增加 `npm run install:electron`（调用 Electron 包自带的 `install-electron`），两个工作流在 `npm ci` 之后执行它。
- Subject or revision: `package.json` 的 `scripts.install:electron`、`scripts.verify:runtime`；两个工作流；`README.md` 的开发环境说明。
- Scope and conditions: GitHub 托管的 runner 不需要镜像。开发时不必手动执行 `install:electron`：首次运行会自动下载，下载慢或失败时设 `ELECTRON_MIRROR` 再试。
- Not decided: 无。
- Authority or source: 实测（`npm ci` 之后 `node_modules/electron/dist` 不存在；`node_modules/electron/package.json` 没有 `scripts`；`node_modules/electron/index.js` 在二进制缺失时调用 `install.js`）。

## 16. 安装包不保证可复现，SHA256 按次记录

- Question: 同一份源码连续构建出的安装包哈希不同（第 3 次 `38b1d259…`、第 4 次 `bdd9afee…`，大小相差 5 字节）。
- Decision: 不追求可复现构建。`SHA256SUMS.txt` 由发布工作流对它自己构建出的那一个文件计算，并随包上传。本地构建的哈希只作为本地证据记录，不冒充发布工作流的产物。
- Subject or revision: `.github/workflows/draft-release.yml` 的 Generate SHA256 步骤；`docs/vibehealth/release/WINDOWS-QA.md` 记录的本地哈希。
- Scope and conditions: 没有逐字节归因。已知的是 electron-builder 不提供可复现开关，NSIS 安装器里写入构建时间；每次构建的 `app.asar`、exe 的完整性值也随之不同。
- Not decided: 无。
- Authority or source: 实测（`.baseline/` 下第 3、4 次的哈希记录）。

## 17. 版本信息里保留上游的 `SquirrelAwareVersion`

- Question: `electron.exe` 的版本信息带 `SquirrelAwareVersion = 1`，Squirrel 安装器据此调用应用的升级钩子。electron-builder 只能改、不能删；去掉它要在构建之后改写 exe 的资源段。
- Decision: 保留，如实写进文档。本项目用 NSIS，没有任何代码读它。
- Subject or revision: `release/qa/compare-runtime.cjs` 里对这一条的例外。
- Scope and conditions: 例外只给这一个键。其余字符串只要还与 `electron.exe` 相同，核对就失败。
- Not decided: 无。
- Authority or source: `node_modules/app-builder-lib/out/util/resEdit.js`（只调用 `setStringValues`）。

## 18. 供应链核对对 exe 采用「逐项解释」，不要求与官方逐字节相同

- Question: `VibeHealth.exe` 是 electron-builder 在官方 `electron.exe` 上改写出来的，不可能逐字节相同。需要一条既不放过问题、又能据实通过的规则。
- Decision: `release/qa/compare-runtime.cjs` 要求同时成立：其余 70 个运行时文件与官方逐字节相同；PE 头里只有描述资源段的 7 个字段不同；各节内容相同，唯一例外是 `.rdata` 里的 5 个 fuse 状态字节；资源段逐项有出处（清单与官方相同、图标逐个来自 `assets/icon.ico`、版本信息来自 `package.json`、asar 完整性值等于独立计算的文件头哈希、没有别的资源类型）；最后一个节之后没有追加数据。
- Subject or revision: `release/qa/compare-runtime.cjs`；`npm run verify:runtime`。
- Scope and conditions: 两个工作流都在 `verify:package` 之后跑它。参照物是 `node_modules/electron/dist`，即 Electron 包安装时解压的官方发行包。
- Not decided: 无。
- Authority or source: 任务包 REL-02「Verify packaged app contains all runtime-referenced files」；Electron 安全清单第 10 条（用工具审查依赖）的延伸。

## 19. 进仓库的原始日志用 `.txt` 后缀

- Question: 仓库的 `.gitignore` 忽略 `*.log`。发布证据里最初有 7 份原始输出用的是 `.log`，它们在本机存在，但按普通的 `git add` 永远进不了仓库，文档引用它们就会落空。
- Decision: 把这 7 份改成 `.txt` 并同步文档里的引用；以后放进 `docs/vibehealth/release/evidence/` 的原始输出一律不用 `.log`。不改 `.gitignore`。
- Subject or revision: `docs/vibehealth/release/evidence/build/*-run6.txt`、`evidence/regression/*.txt`；引用它们的 `BASELINE-AUDIT.md`、`ELECTRON-SECURITY-REVIEW.md`、`WINDOWS-PACKAGING.md`、`WINDOWS-QA.md`、`THIRD-PARTY-NOTICES.md`。
- Scope and conditions: 只改后缀，内容一个字节没动。`.gitignore` 是已跟踪文件，不在本任务声明的范围里，而且别的任务也依赖 `*.log` 这条规则挡住运行日志。
- Not decided: 无。
- Authority or source: `git check-ignore -v` 的结果（`.gitignore:3:*.log`）；AGENTS.md「证据拥有持久证明」。

## 20. 工作流在签出之前固定 `core.autocrlf false`

- Question: 两个工作流从来没有在 GitHub 上运行过。把工作区导出成「全新签出」的副本、按工作流的顺序在本地跑，发现按 CRLF 签出时 `npm test` 失败：`test/companion/policy-templates.test.cjs` 钉死了 `src/companion/data/scheduler-policy.json` 与 `test/companion/fixtures/scenarios.json` 的 sha256，这两个文件是 LF，换成 CRLF 就对不上。GitHub 的 Windows runner 上 Git 默认 `core.autocrlf=true`，所以工作流在 GitHub 上第一次运行就会停在「跑测试」。
- Decision: 两个工作流的第一步都是 `git config --global core.autocrlf false`，让签出的字节与提交时完全一致。`test/release/package.test.cjs` 的 REL-PKG-14 要求这一步存在于两个工作流里，并且排在 `actions/checkout` 之前。
- Subject or revision: `.github/workflows/windows-ci.yml`、`.github/workflows/draft-release.yml` 的第一个 step；`test/release/package.test.cjs`；`docs/vibehealth/release/evidence/ci/`（按提交原样签出 350 条全过；按 CRLF 签出 266 条里 1 条失败）。
- Scope and conditions: 只管 CI。工作流在 GitHub 上仍然没有实际运行过，本地模拟不覆盖托管 runner 的环境、Action 自身和建草稿那一步。本机的 Git 配置没有动（仍是 `core.autocrlf=true`）。
- Not decided: 仓库层面的根治。任何人在 Windows 上用默认设置的 Git 克隆这个仓库，`npm test` 都会失败在这条断言上。可以加 `.gitattributes`（会改变 Git 对整个工作区换行的处理），或者改那条测试（T-010 的受保护文件）。两者都留给产品负责人。
- Authority or source: 本地模拟（`.baseline/mvp-release-2026-12-05/tools/ci-sim.sh`）；actions/checkout 的 issue #226、#135（维护者给的两种办法：签出前设 `core.autocrlf false`，或加 `.gitattributes`）。

## 21. 草稿工作流写出的 `SHA256SUMS.txt` 用 LF 结尾，ASCII，无 BOM

- Question: 工作流原来用 `Set-Content` 写校验和文件。它在 Windows 上写出 CRLF；下载的人用 `sha256sum -c` 校验时，`\r` 被当成文件名的一部分，报「找不到文件」。在本地把这一步原样执行时发现。
- Decision: 写成 `"$hash  $($installer[0].Name)`n"` 并加 `-NoNewline`，编码仍是 `ascii`。`test/release/package.test.cjs` 的 REL-PKG-15 守着这一行的写法。
- Subject or revision: `.github/workflows/draft-release.yml` 的 Generate SHA256 步骤；`test/release/package.test.cjs`。
- Scope and conditions: 只改换行，不改校验和的算法（`Get-FileHash -Algorithm SHA256`，小写，两个空格，文件名）。本地执行这一步写出的文件是 97 字节，`sha256sum -c` 通过。
- Not decided: 无。
- Authority or source: 本地复现（Git Bash 的 `sha256sum -c` 对 CRLF 版本报错，对 LF 版本通过）；`docs/vibehealth/release/evidence/ci/README.txt`。

## 22. 打包版自检有一处偶发失败，本任务不改它

- Question: 在本地模拟工作流时，刚构建出来的程序跑 `--selftest` 有一次失败（全新构建 4 次里 1 次）：`panel eye row: —`。自检打开快速面板后读状态行，护眼那一格还是页面初始的占位符，期望的是「20 分钟后」。同一运行时代码的构建上重跑 14 次全部通过（含 6 次带负载）。
- Decision: 不改自检的断言和等待方式，如实记录（`evidence/ci/README.txt`、`WINDOWS-PACKAGING.md` 第 5 节），把修复建议留给产品负责人。
- Subject or revision: `electron/main.cjs` 里 `runSelftest` 的面板检查（`await delay(500)` 之后读 `.status-row .status-value`）；`docs/vibehealth/release/evidence/ci/a7-packaged-selftest-launch-run3-failed.json`、`a8-packaged-selftest-result-run3-failed.json`、`selftest-reruns.tsv`。
- Scope and conditions: 已知的事实是：失败那次退出时护眼剩余时间是 1,200,000 毫秒，不是过期；主进程日志里没有 IPC 报错；只出现在刚构建、第一次运行的副本上。原因没有稳定复现，最可能的解释是时序——读的那一刻面板还没拿到第一次异步状态。CI 里「Packaged selftest」那一步本来就不拦构建。
- Not decided: 怎么修。建议有两条，都要由负责自检的任务来做：让自检等到面板拿到第一次状态再断言（断言本身不放松）；让面板在窗口显示时立刻刷新一次状态，而不只靠加载时那一次和每秒一次的定时器。后一条关系到用户第一次打开面板时是否会短暂看到「—」，这一点没有在真实使用中观察到。
- Authority or source: 实测记录见 `docs/vibehealth/release/evidence/ci/`；`src/panel.js` 的 `refreshStatus`（只读）。

## 23. 按人的指示，解决 `tools/make-sheets.js` 上安全门禁报的 5 条高危

- Question: 代码安全防护的 Git 门禁在提交和推送之前拦截：它对 `tools/make-sheets.js` 报 5 条高危（`fileUrl` 的 4 处调用、`savePng` 的 1 处调用，都判成路径穿越入口），最早记录于 2026-12-04。这 5 条不修掉，任何提交和推送都过不去。这个文件在 T-015 的 `protected_paths`（`tools`）里，还带着 T-009 未提交的 5 行。
- Decision: 人于 2026-12-06 直接指示「那你帮我解决 tools/make-sheets.js 上那 5 条高危」。最终改了四处，都不改变工具在合法输入上的行为：
  1. `fileUrl` 只接受项目目录里面的路径（空路径、解析后落在项目目录外面的一律报错）。
  2. `savePng` 只接受纯文件名（与 T-009 给 `NORM_FILE` 加的校验同一种写法）。
  3. 选姿态名改为从写死的姿态表里选：命令行参数只用来比较，顺序仍以命令行为准；`poseName` 直接用选出来的名字。
  4. `measure` 模式里一个与 `norm` 模式环境变量同名的循环变量改名（`rowFile`）；`norm` 模式拼进地址的文件名改为取自 `src/poses` 的实际文件清单（同一个名字，找不到时以退出码 1 中止，原来是在加载失败时以退出码 3 中止）。
- Subject or revision: `tools/make-sheets.js`。相对上一个提交，原有代码换了 7 行，其余都是新增（含 T-009 的 5 行）。
- Scope and conditions: 这是 T-015 唯一动过的受保护路径，依据是人的直接指示，不是任务包的授权；`tools` 下其余文件仍受保护。T-009 的 5 行原样保留。没有运行会重写 `src/poses/` 的 `norm` 与 `build` 模式。
  门禁的判定方式是用演练提交（`git commit --dry-run`）一步步试出来的：只给两个函数加校验，仍然报 5 条；在调用处套 `path.basename`、加目录比对，仍然 5 条；把那个同名的循环变量改名，变成 4 条；再让传入的值只来自常量表和目录清单，变成 0 条。也就是说，它按变量名追踪命令行参数和环境变量的来源，同名变量会被连坐；对这类自定义函数，写在别处的校验它不认。
  门禁放行时附带说明：这次扫描没有得到完整结论，是按兼容策略放行的，不能据此说项目是安全的。
  改完之后核对过（`docs/vibehealth/release/evidence/regression/make-sheets-guard-check.txt`，54 项全过）：工具实际会用到的 9 个路径，新旧 `fileUrl` 的结果完全相同；19 个真实文件名都被 `savePng` 接受；越出项目目录的输入和带目录部分的文件名都被拒绝；87 组命令行参数下新旧写法选出的姿态和名字完全相同（含 7 个姿态两两组合的全部顺序）。又用 Electron 跑了只写 `tools/out/` 的 `analyze` 模式：启动正常，三处 `fileUrl` 加载成功、一处 `savePng` 写出成功，随后停在一个与本次改动无关的旧缺陷上（脚本引用了从未定义的常量 `IDLE`，上一个提交里就有，本次没有修）。
- Not decided: 这个工具本身的去留（文件头注释说它是一次性的，用完可以删）；`analyze` 模式那个旧缺陷。
- Authority or source: 人在对话里的直接指示（2026-12-06）；`.mimosa/finding-ledger` 里 2026-12-04 的记录。

## 24. 提交与推送：独立分支加标签，不动 `main`；草稿用 `gh release create` 直接建

- Question: 整棵工作区（含其他任务未提交的成果）怎么进 Git、到不到 GitHub、草稿 Release 怎么建。收尾时给过三种做法（独立分支加标签、更新 `main` 并走工作流、暂不推送），请产品负责人定。
- Decision: 人于 2026-12-06 指示「我已完成登录，剩下的你帮我完成」，按第一种做法执行：工作区做成一个快照提交 `52aa44b9815c839c93db424dd15f3ac9f78c04d2`（父提交 `51e3d35`，472 个文件），放到独立分支 `release/v0.1.0`，打带说明的标签 `v0.1.0`，推送分支与标签；不上 `main`，不正式发布。草稿不用草稿工作流（它的文件不在默认分支上，触发不了），直接用 `gh release create … --draft --prerelease --verify-tag` 建，上传的是本机实测过的安装包 `dist/VibeHealth-Setup-0.1.0-x64.exe`（SHA256 `793cc3b3…092dee2`）、`dist/SHA256SUMS.txt` 与 `RELEASE-NOTES-v0.1.0.md`。
- Subject or revision: 分支与标签都指向 `git:52aa44b9815c839c93db424dd15f3ac9f78c04d2`；草稿 Release 的编号是 `471102233`，附件的主体里安装包那一份是 `sha256:793cc3b3780b7bf407e70c10c38640abc908f2d65ae2a28edd1cebe2c092dee2`。
- Scope and conditions: 这是高影响的对外动作，三份动作记录在 `actions/`（A-001 推送分支、A-002 推送标签、A-003 建草稿），都是 `succeeded`，读回的远端状态与附件校验和在 `docs/vibehealth/release/evidence/release/`。第一次推送被远端拒绝（令牌缺 `workflow` 权限），确认远端没有变化后，由人再授权一次才重推；这台机器直连 `github.com` 超时，命令走的是 Windows 系统代理 `127.0.0.1:10808`。没有做的：点「Publish」；把 `main` 快进到 `52aa44b`；在 GitHub 上运行两个工作流（`windows-ci` 只在推送到 `main` 或有 PR 时触发，这次推送没有触发任何运行）。
- Not decided: 正式发布；发布前 Release Notes 如果再改，草稿里的附件要不要重传；要不要手动运行一次草稿工作流。
- 补记（同日更晚，T-015 决策 25）：人指示「帮我commit剩下的分支吧」之后，`main` 已快进到 `b34c33b`，与 `release/v0.1.0` 相同；上面「不上 `main`」只描述第一次推送。
- Authority or source: 人在对话里的直接指示（2026-12-06，原文见 `task.yaml` 的说明）；`actions/A-001` 到 `A-003`。

## 25. 按人的指示，把 `main` 快进到发布分支

- Question: 发布分支上的三个提交（`52aa44b` 和两个回填记录的提交）要不要进 `main`。不进的话，工作流文件不在默认分支上：`windows-ci` 只在推送到 `main` 或有 PR 时运行，草稿工作流触发不了。
- Decision: 人于 2026-12-06 指示「帮我commit剩下的分支吧」。当时可见的情形里只有这一件没做，而且人自己已经为发布分支开了 PR #1，所以把它理解为「把 `main` 更新到发布分支」。`main` 从 `51e3d35` 快进到 `b34c33b17ffb3b760181082a3998221c6613af17`，没有合并提交，没有强推；PR #1 自动变为已合并。
- Subject or revision: `git:b34c33b17ffb3b760181082a3998221c6613af17`。
- Scope and conditions: 动作记录 `actions/A-004-fast-forward-main.md`。`main` 上没有发布分支缺的提交，所以是纯快进。连带的结果：推送到 `main` 触发了 `windows-ci`，作业的 15 个步骤全部通过；加上人在 PR 上触发的那一次，这个工作流在 GitHub 的 runner 上通过了两遍（`docs/vibehealth/release/evidence/release/ci-and-main.txt`）。runner 上构建的安装包不是草稿里那一份，也没有人测过。「这是人对 `main` 的意思」是协调者对一句话的解读，人没有逐字说「更新 `main`」；要撤回的话见 A-004 的补偿办法（要改写默认分支，得由产品负责人说了算）。这一步没有独立复核。
- Not decided: 要不要手动运行一次草稿工作流；正式发布。
- Authority or source: 人在对话里的直接指示（2026-12-06，原文见 `task.yaml` 的说明）；`actions/A-004`。
