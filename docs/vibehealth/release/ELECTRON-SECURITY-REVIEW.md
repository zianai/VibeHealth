# Electron 运行时与安全审查（REL-01）

日期：2026-12-06。任务：T-015（`work/active/T-015-mvp-release-windows/`）。对象：本地工作区在发布加固之后的 `electron/`、`app/`、`src/` 与 `package.json`。

本文件只写已经核实的事。每条结论后面注明证据在哪里；没有证据的写「未核验」。

## 1. 版本：45.6.1 是受支持稳定线的最新 patch

| 项 | 值 | 来源 |
|---|---|---|
| `package.json` / lockfile 的 Electron | `45.6.1`（精确版本） | `package.json`、`package-lock.json` |
| npm 上的 `latest` | `45.6.1`，发布于 2026-12-03 | `npm view electron@latest version`、`npm view electron time` |
| 受支持的大版本 | 45（Current）、44、43 | Electron 官方时间线与发布页（「最近三个稳定大版本受支持」，没有 LTS） |
| v45 线的最新 patch | `45.6.1` | npm 版本列表：45.4.1 → 45.6.1 |

Electron 37 已于 2026-01 结束支持。公开 main（`51e3d35`）仍是 `37.10.3`，本地工作区在 PC-14（T-011）已经升到 `45.6.1`；本轮不重复升级，只做核实、补审查与回归（T-015 决策 2）。

## 2. 从 37 到 45 的破坏性变更，逐条对照本工程

| 大版本 | 变更 | 与本工程的关系 |
|---|---|---|
| 38 | 移除 `webContents` 的 `plugin-crashed`；弃用 `webFrame.routingId`；macOS 11 起步 | 不使用 |
| 39 | `window.open` 弹出的窗口一律可调整大小；离屏共享纹理的 `paint` 数据结构变化；ASAR 完整性转正 | 不使用 `window.open`（已拒绝）；离屏窗口只用位图输出 |
| 40 | 渲染进程里使用 `clipboard` 弃用 | 不使用 |
| 41 | PDF 在同一 WebContents 内渲染；cookie `changed` 的原因值变化 | 不使用 |
| 42 | **离屏渲染默认 `deviceScaleFactor` 变为 1.0**（以前跟随主屏缩放）；npm 包不再在 postinstall 下载二进制 | 只影响自检里合成截图（`preview-panel*.png`）的像素尺寸，没有断言依赖它。二进制在第一次 `require('electron')` 时自动下载；CI 里没有这一步，所以工作流显式执行 `npm run install:electron`（T-015 决策 15） |
| 43 | 对话框默认打开「下载」目录；`toBitmap()` 归一到 sRGB；最后一个提供 32 位二进制的大版本 | `toBitmap()` 用于取 alpha 轮廓（`electron/figure.cjs`），颜色空间归一不影响 alpha；本发布只做 x64 |
| 44 | 不再提供 `win32-ia32` 二进制；`clipboard` 模块不再暴露给渲染进程 | 目标是 x64；不使用 clipboard |
| 45 | **沙箱 preload 不再带 Node 垫片**：`require()` 只能加载 `electron`、`electron/renderer`、`electron/common`，没有 `Buffer`、`setImmediate`、events/timers/url | 两份 preload 只 `require('electron')` 并使用 `contextBridge` 与 `ipcRenderer`，不受影响（`electron/preload.cjs`、`electron/app-preload.cjs`） |
| 45 | ASAR 里的文件描述符只对 Node 的 fs 有效；以写方式打开会得到 `EACCES` | 运行时只用 `readFileSync` / `copyFileSync` 读包内文件；写入都发生在用户数据目录 |
| 45 | 屏幕采集在权限回调里记为 `display-capture` | 本工程对权限请求一律拒绝，不区分类型 |
| 45 | **Windows 新增 `electron_wer.dll`，要随可执行文件一起分发，改名时要跟着改** | 已核对构建产物：`VibeHealth_wer.dll` 在 `VibeHealth.exe` 旁边（`release/verify-package.cjs` 的第 3 项）。应用从不调用 `crashReporter.start()`，所以这个帮助库不会被注册，只作为 Electron 发行包的一部分随行 |

Windows 10：38 到 45 之间没有哪个大版本提高 Windows 的最低版本；Electron 45 仍支持 Windows 10 及以上，x64。

依据：Electron 官方博客各版本的发布公告与 <https://www.electronjs.org/docs/latest/breaking-changes>（由只读的文档调研取得，2026-12-05）。调研里有一条「Chromium 160 将不再支持 1809 之前的 Windows 10」的说法无法从官方页面直接打开核对，记为**未核验**，本发布的兼容目标是 Windows 10 22H2。

## 3. 官方安全清单逐项对照

Electron 安全清单（<https://www.electronjs.org/docs/latest/tutorial/security>）共 20 项。

| # | 清单项 | 结论 | 证据 |
|---|---|---|---|
| 1 | 只加载安全内容 | 成立。四扇窗口只加载随应用走的本地文件（`loadFile`），没有任何远程地址 | `electron/main.cjs`；第 3 节的导航测试 |
| 2 | 不为远程内容开启 Node 集成 | 成立（没有远程内容，且 `nodeIntegration: false`） | 自检 `release-hardening`：四扇窗口的页面配置 |
| 3 | 开启上下文隔离 | 成立：四扇窗口都是 `contextIsolation: true` | 同上 |
| 4 | 开启进程沙箱 | 成立：四扇窗口都是 `sandbox: true`；渲染端拿不到 `require`、`process` | 同上；`selftest-app.cjs` 的 UI30 |
| 5 | 用 `setPermissionRequestHandler` 处理权限 | **本轮补上**。以前没有处理器，而 Electron 的默认行为是「全部自动批准」。现在请求与检查都一律拒绝 | `electron/main.cjs` 的 `refuseAllPermissions()`；自检：定位返回错误码 1，`Notification.permission` 为 `denied` |
| 6 | 不关闭 `webSecurity` | 成立：四扇窗口都是 `webSecurity: true` | 自检 `release-hardening` |
| 7 | 定义 CSP 并用严格的规则 | **本轮补齐**。主窗口原先已有；桌宠、快速面板、旧设置三页原先没有，现在都有。三页都是 `default-src 'none'`、`script-src 'self'`、`connect-src 'none'`；桌宠与旧设置页因为姿态图的帧数写在 `style` 属性里，样式允许内联，快速面板连样式也只认本站 | 三个 HTML 的 meta；自检：内联事件处理器被执行了吗——没有，CSP 记录到 `script-src` 违规；`fetch` 被 `connect-src` 拦下 |
| 8 | 不开启 `allowRunningInsecureContent` | 成立（默认 false，自检断言） | 自检 `release-hardening` |
| 9 | 不开启实验特性 | 成立 | 同上 |
| 10 | 不用 `enableBlinkFeatures` | 成立（没有使用） | `electron/main.cjs` |
| 11 | `<webview>` 不用 `allowpopups` | 不使用 webview；`webviewTag` 为 false，并且 `will-attach-webview` 被阻止 | 自检 `release-hardening`；`lockToOwnPage()` |
| 12 | `<webview>` 校验选项与参数 | 不使用 webview | 同上 |
| 13 | 禁用或限制导航 | 主窗口原先已限制；**本轮给桌宠、快速面板、旧设置三扇窗口补上**。应用没有任何要跳去的地址，所以是全部拒绝 | `lockToOwnPage()`；自检：三扇窗口被要求跳到别的页面时原地不动 |
| 14 | 禁用或限制新窗口的创建 | 主窗口原先已拒绝；**本轮补到其余三扇** | `setWindowOpenHandler(() => ({ action: 'deny' }))`；自检：`window.open` 返回 null |
| 15 | 不把不可信内容交给 `shell.openExternal` | 成立：整个应用没有任何 `shell.openExternal` 调用，外部地址白名单为空 | T-013 的契约测试（`test/app/contracts.test.cjs` UI31/UI32）；源码检索 |
| 16 | 使用当前版本的 Electron | 成立：45.6.1 | 第 1 节 |
| 17 | 校验每一条 IPC 的发送方 | **本轮补齐**。主窗口与导航通道原先已有；桌宠、快速面板、旧设置窗口的 14 条旧通道原先完全没有校验，现在每条都先过 `electron/ipc-policy.cjs`：哪扇窗口能调、参数合不合法 | `test/release/ipc-policy.test.cjs`（发布套件 35 条里的 8 条）；自检 `release-ipc`：桌宠与快速面板越权调用各自被拒，理由点名窗口，状态不留痕迹；安装版上的真实拒绝见下方 |
| 18 | 避免使用 `file://` 协议，优先自定义协议 | **没有做，记为已知偏差**。四扇窗口都用 `loadFile` 从 `file://` 加载。改用自定义协议要动页面里所有相对地址、字体加载与 CSP 的同源判定，也会让 T-013、T-014 的实测证据整体过期，超出本次发布的范围。在只加载本地文件、导航与新窗口全部拒绝、CSP 为 `default-src 'none'` 的前提下，残余风险低；建议在下一个版本单独做 | 本节；T-015 决策 12 |
| 19 | 检查可以改动哪些 fuse | **本轮处理**。关掉了应用用不到的三项，打开了两项完整性校验；`grantFileProtocolExtraPrivileges` 保持默认开启，因为页面就是从 `file://` 加载的 | `package.json` 的 `build.electronFuses`；`release/verify-package.cjs` 直接读 exe 里的状态位核对（`evidence/build/verify-package-run6.txt`）；`release/qa/compare-runtime.cjs` 把它和官方二进制对照（`evidence/build/verify-runtime-run6.txt`） |
| 20 | 不把 Electron 的能力暴露给不可信的网页内容 | 成立。主窗口只拿到 5 个方法（`electron/app-preload.cjs`），桌宠一侧只拿到固定的方法，传不进任意通道名 | T-013 的测试（UI30、UI11）；本轮没有改动两份 preload |

自检与实机证据的出处：下面各条里说的「自检」指打包版 `--selftest` 的结果（`evidence/smoke/packaged-selftest-result-run6.json`、`packaged-legacy-selftest-result-run6.json`）；「安装版实测」指 `WINDOWS-QA.md` 第 3、6 节引用的文件。安装版上真实发生过的拒绝有两处：桌宠页面要求打开设置、要求退出，都被以「不接受来自 pet 的调用」拒绝（`evidence/qa/06-quit-from-pet.txt`、`WINDOWS-QA.md` 第 6 节）。

**asar 完整性是实测的，不只是配置。** 把 `win-unpacked` 复制一份、改动 `resources/app.asar` 文件头的一个字节后，程序启动即终止，退出码 `0x80000003`，日志是 `Integrity check failed for asar archive entry '<header>'`，并列出期望的哈希（与核对脚本独立算出的相同）和实际的哈希（`evidence/smoke/smoke-packaged-tampered-run6.json`）。

fuse 的最终取值（从构建出的 `VibeHealth.exe` 里读到的，并与官方二进制对照过）：

| fuse | 状态 | 理由 |
|---|---|---|
| `runAsNode` | 关 | 应用不用 `ELECTRON_RUN_AS_NODE` |
| `enableNodeOptionsEnvironmentVariable` | 关 | 应用不依赖 `NODE_OPTIONS`、`NODE_EXTRA_CA_CERTS` |
| `enableNodeCliInspectArguments` | 关 | 应用不需要 `--inspect`；发布版里主进程调试口不打开 |
| `enableEmbeddedAsarIntegrityValidation` | 开 | 启动时校验 `app.asar` 的文件头与 exe 里记录的哈希一致 |
| `onlyLoadAppFromAsar` | 开 | 只从 `app.asar` 加载应用，不回落到 `app/` 目录 |
| `loadBrowserProcessSpecificV8Snapshot` | 默认 | 没有单独的浏览器进程快照文件 |
| `grantFileProtocolExtraPrivileges` | 默认（开） | 页面从 `file://` 加载；关闭后的行为没有实测，不在这次发布里冒险 |

## 4. 依赖审计（`npm audit`）

| 时点 | 结果 |
|---|---|
| 加入 electron-builder 之前（只有 Electron 一个开发依赖） | 0 个漏洞 |
| 加入 `electron-builder@26.18.1` 之后 | 12 条：11 条中危、1 条高危；全部在构建工具的传递依赖里，**没有一条在随应用分发的东西里**（应用没有任何运行时依赖） |

逐条结论：

- **高危：`tar < 8.0.0`**（多条关于解压时符号链接逃逸与资源耗尽的通告）。`app-builder-lib@26.18.1` 声明的是 `^7.5.7`，已装 7.5.24；修复版本都在 8.x，不在它的版本范围内，所以 `npm audit fix`（非 `--force`）改不动——实际运行过，退出码 1，什么也没改。**实际暴露面**：`app-builder-lib` 只在解压 `.tar.gz` / `.tgz` / `.tar.xz` 归档时调用 `tar`（Linux 与 macOS 的 Electron 发行包，以及 tar 格式的工具包）。Windows x64 的 NSIS 构建下载的是 Electron 的 `.zip`，走 zip 解压路径，不经过 `tar`；NSIS 工具是 7z 格式。归档来源是 electron-userland 在 GitHub 上固定版本的发布件。判定：已解释、不随应用分发、本构建路径不执行。不用 `overrides` 把 `tar` 强行改成 8.x，也不按 `--force` 的建议把 electron-builder 降回 25.1.0。
- **中危 11 条**：`minimatch` 7.0.0–11.0.7（两条：glob 片段放大的拒绝服务；`minimatch.escape()` 的输出问题）、`glob` ≤ 14.0.5（根路径含花括号时绝对 ignore 模式失效），以及因此被连带标记的 `@electron/asar`、`@electron/universal`、`app-builder-lib`、`dmg-builder`、`electron-builder`、`electron-builder-squirrel-windows`、`electron-winstaller`、`temp`、`rimraf`。都只在构建期运行在本机或 CI 上，处理的是仓库自己的文件列表。`npm` 给出的修复是降级 electron-builder 到 25.1.0（跨大版本），不做。

结论：没有未解释的严重或高危漏洞（WIN36）。原始输出在 `docs/vibehealth/release/evidence/npm-audit-*.json`。

## 5. 回归结果

| 运行 | 改动前 | 改动后（最终一次） |
|---|---|---|
| `npm test` | 退出码 0，316 通过 | 退出码 0，**351 通过**（原 316 + 发布套件 35），0 失败，0 跳过（`evidence/regression/npm-test-final.txt`） |
| 同一套 `npm test`，在「全新签出」的副本里 | — | 退出码 0，351 通过，跑了两次都一样（`evidence/ci/a2-npm-test.txt`、`a2b-npm-test-run4.txt`；见 `WINDOWS-PACKAGING.md` 第 5 节） |
| `npm run selftest`（开发态） | `ok: true`，47 条 | `ok: true`，54 条（多了 `release-hardening` 与 `release-ipc`） |
| `npm run selftest:legacy`（开发态） | `ok: true`，25 条 | `ok: true`，25 条 |
| 打包版 `VibeHealth.exe --selftest` | — | 退出码 0，54 条 |
| 打包版 `--selftest --legacy-ui` | — | 退出码 0，25 条 |
| 打包版 `--shot`、`--shot-app` | — | 退出码 2，被拒绝（T-015 决策 13） |
| 网络观察（不带调试端口，75 秒，609 次采样） | — | 4 个进程，0 个 TCP/UDP 端点（`evidence/qa/13-network-observation.json`） |

中途还有一次 `npm ci` 之后的 `npm test`：退出码 0，347 通过（当时发布套件是 31 条，之后又加了 4 条）。

原始输出在 `docs/vibehealth/release/evidence/`（`regression/`、`smoke/`、`qa/`、`ci/`）。

## 6. 没有做、需要知道的事

- **`file://` 协议**（清单第 18 项）：见上表，记为已知偏差（T-015 决策 12）。
- **代码签名**：没有证书，构建未签名。对构建出的 exe 调用 `Get-AuthenticodeSignature`，结果是 `NotSigned`。Windows SmartScreen 会对未知发布者的程序给出警告，这一点写进了 Release Notes；不指导用户关闭任何安全防护。
- **安装版运行的权限**（实测，`evidence/qa/04-running.json`）：用受限令牌启动的安装版，4 个进程里 Administrators 组都是「仅拒绝」；主进程的完整性级别是 High，渲染进程是 Untrusted（沙箱）。
- **应用图标**：安装包与 exe 用的是仓库里现成的 `assets/icon.ico`（产品角色的头像，仓库初始快照就有）；运行时的托盘与窗口图标是代码画的鲸尾圆标（`electron/icon.cjs`）。两者不一致是现状，最终用哪个由产品负责人定（T-015 决策 14）。
- **渲染进程崩溃后的处理**：没有 `crashReporter`，也没有任何崩溃上报。主窗口的渲染进程崩溃后会自己收掉并在下次打开时重建（T-013 的自检覆盖）；桌宠窗口的渲染进程崩溃不在本轮处理范围内，记为已知限制。
- **`setIgnoreMouseEvents` 的转发**在活动窗口以更高完整性级别运行时会暂时失效（官方文档的说明）。本应用不提升权限，普通情形不受影响。
- **依赖审计的范围**：`npm audit` 查的是开发依赖（Electron 与构建工具）。应用没有任何运行时依赖，安装包里除 Electron 运行时外只有本仓库自己的代码、一份字体子集和几张姿态图。
