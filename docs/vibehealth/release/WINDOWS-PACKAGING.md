# Windows 打包说明（REL-02）

日期：2026-12-06。任务：T-015。对象：`package.json` 的 `build` 配置、`release/` 下的核对脚本，以及本地构建出的 `dist/VibeHealth-Setup-0.1.0-x64.exe`。

## 1. 怎么构建

```bash
npm ci
npm run package:win        # electron-builder --win nsis --x64 --publish never
npm run verify:package     # 包里的文件与运行时清单逐一对照，再读 exe 里的 fuse 状态位
npm run install:electron   # 只有在 node_modules/electron/dist 还不存在时才需要（CI 里就是这种情况）
npm run verify:runtime     # 安装目录里的 Electron 运行时与官方发行包逐文件对照
```

产物在 `dist/`：安装包 `VibeHealth-Setup-0.1.0-x64.exe`、解包目录 `win-unpacked/`、electron-builder 的调试记录 `builder-debug.yml`。

**网络。** electron-builder 要下载 NSIS 工具包和 Electron 发行包。直连 GitHub 超时的网络可以在命令行设两个环境变量走镜像（`ELECTRON_BUILDER_BINARIES_MIRROR`、`ELECTRON_MIRROR`，本次用的是 npmmirror）。它们不写进仓库。校验方式不因走镜像而改变：Electron 发行包的哈希与 `electron` 包自带的 `checksums.json` 核对（本次 `e7677a96d51a…`，一致），工具包的校验和写死在 electron-builder 里。

**本次实测的结果**（`evidence/build/`）：构建成功；`verify:package` 16 项通过；`verify:runtime` 的结论是 `runtime verified`；安装包 112,510,021 字节，SHA256 `793cc3b3780b7bf407e70c10c38640abc908f2d65ae2a28edd1cebe2c092dee2`。

## 2. 配置逐项说明

| 配置 | 值 | 为什么 |
|---|---|---|
| `appId` | `com.vibehealth.app` | 沿用 PD-08。它同时是快捷方式的应用标识、开机启动注册表值的名称，发布后不能改（T-015 决策 1） |
| `productName` | `VibeHealth` | exe、安装目录、「应用和功能」里的名称 |
| `asar` | `true` | 应用代码打成 `resources/app.asar` |
| `publish` | `null` | 首发没有自动更新。不显式写 `null` 的话，electron-builder 会从 `.git` 认出仓库并生成 `app-update.yml` |
| `files` | 40 个运行时文件的清单（见下） | 只带程序真正用到的文件。测试、文档、设计稿、没有接入的三套引擎、预览页都不进包 |
| `electronFuses` | 见下 | 把应用用不到的 Electron 开关关掉 |
| `win.target` | `nsis`，`x64` | 首发只有一个 NSIS x64 安装包，不做 MSI、MSIX、便携版 |
| `win.icon` | `assets/icon.ico` | 仓库里现成的图标，16 到 256 像素共 6 层（T-015 决策 14） |
| `win.artifactName` | `VibeHealth-Setup-${version}-${arch}.${ext}` | 固定成 `VibeHealth-Setup-0.1.0-x64.exe`，工作流按这个名字找文件 |
| `win.requestedExecutionLevel` | `asInvoker` | exe 的清单要求以启动它的用户身份运行，不请求提升 |
| `nsis.oneClick` | `false` | 辅助安装器：有安装选项、安装位置、完成三个页面 |
| `nsis.perMachine` | `false` | 默认装到当前用户。它只决定默认值，「安装选项」页仍然让用户选（见第 4 节） |
| `nsis.allowToChangeInstallationDirectory` | `true` | 「选定安装位置」页 |
| `nsis.createDesktopShortcut`、`createStartMenuShortcut` | `true` | 桌面和开始菜单各一个快捷方式 |
| `nsis.runAfterFinish` | `true` | 完成页有「运行 VibeHealth」 |
| `nsis.differentialPackage` | `false` | 不为差分更新生成 `.blockmap` |
| `nsis.installerLanguages`、`language` | `zh_CN`、`en_US`；`2052` | 安装器有简体中文和英文两种界面，默认简体中文（T-015 决策 10） |
| `deleteAppDataOnUninstall` | 不写（默认 `false`） | 卸载不删用户数据 |

**`files` 清单怎么来的。** `release/runtime-inventory.cjs` 从入口出发，顺着 `require`、HTML 的 `src`/`href`、CSS 的 `url()`、姿态图的路径把运行时真正会读的文件找出来，共 40 个：`electron/` 与 `app/` 下的代码、`src/scheduler.cjs`、`src/sprite.js`、桌宠与快速面板的三组页面、9 张姿态图、字体子集、界面要读的来源登记 `src/health/data/evidence.json`。`package.json` 不用写，electron-builder 总会带上；`src/fonts/**` 还带上了 OFL 许可，这是字体许可的要求。`verify:package` 用同一份清单反过来核对包里的每一个文件：缺一个不行，多一个要能解释。

**fuse。**

| fuse | 状态 | 理由 |
|---|---|---|
| `runAsNode` | 关 | 不用 `ELECTRON_RUN_AS_NODE` |
| `enableNodeOptionsEnvironmentVariable` | 关 | 不依赖 `NODE_OPTIONS`、`NODE_EXTRA_CA_CERTS` |
| `enableNodeCliInspectArguments` | 关 | 发布版不需要 `--inspect` |
| `enableEmbeddedAsarIntegrityValidation` | 开 | 启动时校验 `app.asar` 的文件头 |
| `onlyLoadAppFromAsar` | 开 | 只从 `app.asar` 加载，不回落到 `app/` 目录 |
| `enableCookieEncryption`、`loadBrowserProcessSpecificV8Snapshot`、`grantFileProtocolExtraPrivileges` | 保持官方默认 | 见 T-015 决策 9 |

## 3. 包里有什么

- **`resources/app.asar`**：43 个文件，解开约 1.6 MB——40 个运行时文件、`package.json`、字体的许可与说明。包里的 `package.json` 只剩 7 个字段：`name`、`productName`、`version`、`private`、`description`、`author`、`main`；`scripts`、`devDependencies`、`build` 都被 electron-builder 去掉了。
- **Electron 运行时**：70 个文件与官方 Electron 45.6.1 发行包**逐字节相同**（`evidence/build/verify-runtime-run6.txt`）。
- **`VibeHealth.exe`**：它就是官方的 `electron.exe` 被 electron-builder 改写过。`release/qa/compare-runtime.cjs` 要求每一处差别都有出处，本次全部对上：
  - PE 头里有 7 个字段不同，都是资源段变大带动的（资源目录大小、资源节的长度、重定位节的位置、映像大小）。
  - 各节的代码与数据相同，只有 `.rdata` 里 5 个字节不同，正是 fuse 状态位：官方是 `101100011`，这里是 `000011011`。
  - 资源段逐项有来源：清单与官方的相同（`asInvoker`）；6 个图标逐个来自 `assets/icon.ico`；版本信息来自 `package.json`（公司名 `zianai`、`FileVersion 0.1.0`、`ProductName VibeHealth`）；asar 完整性值等于在核对脚本里独立算出的 `app.asar` 文件头哈希；没有别的资源类型。
  - 节的后面没有追加数据。
- **`VibeHealth_wer.dll`**：Electron 45 起随可执行文件改名，内容与官方的 `electron_wer.dll` 相同。
- **`resources/elevate.exe`**：electron-builder 为带 NSIS 目标的工程默认放进的提权辅助程序。本应用的代码不调用它。
- **没有的东西**：没有自动更新配置，没有测试、文档、设计稿，没有 `src/context`、`src/companion`，没有预览页，没有 `src/health/data/rules.json`。

## 4. 安装器实际做了什么（`evidence/qa/`）

**默认位置**是 `%LOCALAPPDATA%\Programs\VibeHealth`。装进去的是 17 个顶层文件（约 324 MB）、`locales\`（55 个文件）、`resources\`（`app.asar` 与 `elevate.exe`）。

**注册表**只写当前用户：`HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\{7669ff63-0b77-546f-94e1-3ba378b92caf}`，里面有显示名称「VibeHealth 0.1.0」、版本、发布者 `zianai`、图标、卸载命令和静默卸载命令。不写 `InstallLocation` 与 `InstallDate`，所以「应用和功能」里不显示安装日期。

**快捷方式**两个：开始菜单与桌面，都指向安装目录里的 `VibeHealth.exe`，应用标识是 `com.vibehealth.app`。

**图形向导**有四页：安装选项（为哪位用户安装，默认「仅为我安装」）→ 选定安装位置 → 安装进度 → 完成（勾选「运行 VibeHealth」）。

- 「安装选项」页是 electron-builder 辅助安装器的固定页面，`perMachine: false` 只是把默认值设成「仅为我安装」。选「所有用户」会请求管理员权限，这一条路径没有测。
- 安装位置可以改成别的目录。electron-builder 的安装脚本会在路径里不含「VibeHealth」时自动补一层同名的子目录——这一条是读它的模板脚本得出的，没有实测。

**静默安装**是 `VibeHealth-Setup-0.1.0-x64.exe /S`。程序正在运行时，静默安装会先让它退出（退出时写了状态文件）再安装。

**卸载**是安装目录里的 `Uninstall VibeHealth.exe /currentuser`，加 `/S` 是静默卸载。图形卸载只有欢迎页（点「下一步」即开始，没有第二道确认）、进度、完成。两种方式都会移除程序目录、卸载条目和两个快捷方式，**保留 `%APPDATA%\VibeHealth`**。

**开机启动**由应用自己写：`HKCU\Software\Microsoft\Windows\CurrentVersion\Run` 里名为 `com.vibehealth.app` 的值。值名是应用标识，不是显示名。

## 5. CI 与草稿 Release 工作流

两个文件：

- `.github/workflows/windows-ci.yml`：推送到 `main`、提 PR 或手动触发。装依赖、跑全部测试、构建、两项核对，再把安装包存成产物（保留 14 天）。打包版自检那一步只记结果、不拦构建，因为在托管的 runner 上还没有证明稳定。
- `.github/workflows/draft-release.yml`：只手动触发，输入一个已经推到远端的 tag。从那个 tag 构建、测试、算 SHA256，再用 `gh release create --draft --prerelease --verify-tag` 建草稿，挂上安装包、`SHA256SUMS.txt` 与 Release Notes。它从不发布。

**它们都还没有在 GitHub 上实际运行过。** 本机做过最接近的替代（`evidence/ci/`，导读在 `evidence/ci/README.txt`）：把工作区用临时索引导出成一份「全新签出」的副本，按工作流的顺序跑 `npm ci`、`npm test`（351 条）、`npm run install:electron`、`npm run package:win`、`npm run verify:package`、`npm run verify:runtime`，再对构建出的程序跑 `--selftest`。最终的工作区这样完整跑了两次：前六步两次都通过；**打包版自检一次失败、一次通过**（见下面「自检有一处偶发失败」）。此外，两个工作流里全部 18 个 PowerShell 步骤用 PowerShell 自带的解析器逐个解析，0 个错误；「Generate SHA256」与「Verify tag and package version」两步在本地实际执行过。三个 Action 都按提交哈希固定，并逐个与 GitHub 上 tag 指向的提交核对过。托管 runner 的环境、Action 自身和用 `GITHUB_TOKEN` 建草稿那一步没有验证。

**要触发草稿工作流，它的文件必须先在默认分支上。** GitHub 的文档写明：`workflow_dispatch` 只在「工作流文件存在于默认分支」时才会触发，而且要先运行过一次，之后才能用 API 或 `gh` 针对任意分支或 tag 触发。所以只把成果推到一个独立分支和标签上，草稿工作流是跑不起来的。

**换行符。** GitHub 的 Windows runner 上，Git 默认 `core.autocrlf=true`，签出时会把 LF 转成 CRLF。`test/companion/policy-templates.test.cjs` 钉死了两份数据文件的 sha256，而它们是 LF；转换之后这条测试失败。本机按 CRLF 导出副本复现过（`evidence/ci/b2-npm-test.txt`）：266 条里 1 条失败，后面的两套测试没有跑。所以两个工作流的第一步都是 `git config --global core.autocrlf false`，让签出的字节与提交时完全一致；`test/release/package.test.cjs` 的 REL-PKG-14 守着这一步排在签出之前。这是在本地模拟中发现的，发现之前两个工作流在 GitHub 上第一次运行就会停在「跑测试」。

**`SHA256SUMS.txt` 用 LF 结尾。** 它原来由 `Set-Content` 写出，在 Windows 上是 CRLF；`sha256sum -c` 会把 `\r` 当成文件名的一部分，校验失败。现在那一行自带换行并加 `-NoNewline`（ASCII，无 BOM），REL-PKG-15 守着它（T-015 决策 21）。

**自检有一处偶发失败，没有修。** 刚构建出来、第一次运行的程序跑 `--selftest`，4 次里有 1 次失败在 `panel eye row: —`：自检打开快速面板后读状态行，护眼那一格还是页面初始的占位符。失败那次退出时护眼剩余时间是 20 分钟，不是过期；主进程日志里没有 IPC 报错。同一运行时代码、已经在磁盘上放了一阵的构建上重跑 14 次（含 6 次带负载）全部通过。原因没有稳定复现，最可能是时序：读的那一刻面板还没拿到第一次异步状态。本任务没有改自检的断言（T-015 决策 22）；证据原样保留在 `evidence/ci/`，失败的那一次没有被后来的通过覆盖。CI 里「Packaged selftest」那一步本来就不拦构建。

**换行符。** GitHub 的 Windows runner 上，Git 默认 `core.autocrlf=true`，签出时会把 LF 转成 CRLF。`test/companion/policy-templates.test.cjs` 钉死了两份数据文件的 sha256，而它们是 LF；转换之后这条测试失败。本机按 CRLF 导出副本复现过（`evidence/ci/b2-npm-test.txt`）：266 条里 1 条失败，后面的两套测试没有跑。所以两个工作流的第一步都是 `git config --global core.autocrlf false`，让签出的字节与提交时完全一致；`test/release/package.test.cjs` 的 REL-PKG-14 守着这一步排在签出之前。这是在本地模拟中发现的，发现之前两个工作流在 GitHub 上第一次运行就会停在「跑测试」。

**由此带出的仓库层面的问题，本任务没有处理。** 任何人在 Windows 上用默认设置的 Git 克隆这个仓库，拿到的就是 CRLF 版本，`npm test` 会失败在这条断言上。本机之所以通过，是因为那两个文件是直接写进工作区的，没有经过签出。根治要么加 `.gitattributes`（它会改变 Git 对整个工作区换行的处理，可能让许多文件显示为已修改），要么改那条测试（T-010 的受保护文件）。两者都超出本任务的范围，留给产品负责人。

## 6. 需要知道的限制

- **没有代码签名。** 没有证书，exe 与安装包都未签名（`Get-AuthenticodeSignature` 的结果是 `NotSigned`）。Windows SmartScreen 会对未知发布者的程序给出警告，这一点写在 Release Notes 里。
- **安装包不可复现。** 同一份源码连续构建，安装包的哈希不同（T-015 决策 16）。本文的 SHA256 只属于本地构建的这一份；GitHub 工作流会构建出自己的那一份，`SHA256SUMS.txt` 由工作流对它自己构建的文件计算。
- **版本信息里留着上游的 `SquirrelAwareVersion = 1`。** 没有任何代码读它（T-015 决策 17）。
- **完成页左侧是 electron-builder 的默认插图**，不是品牌图。
- **安装包图标与运行时的托盘图标不是同一个图**（T-015 决策 14）。
