# Windows 实机验收记录（REL-05）

日期：2026-12-06。任务：T-015。对象：本地构建的 `VibeHealth-Setup-0.1.0-x64.exe` 对应的安装、运行、升级、卸载。

**结论：在一台 Windows 11 上，42 项里 32 项通过（其中 11 项有保留意见，见表下注），0 项失败，10 项没有执行（同日补做了 WIN42、解除了 WIN41 的保留：草稿 Release 已建成，见第 3 节）。Windows 10、其他缩放比例、第二个 Windows 用户、睡眠与锁屏这四类没有条件测，发布前必须由人补做（见第 5 节）。**

## 1. 证据记录

| 项 | 值 |
|---|---|
| 操作系统 | Microsoft Windows 11 专业版，10.0.26200 |
| CPU 架构 | x64 |
| 应用版本 | 0.1.0（`VibeHealth.exe` 的 `FileVersion 0.1.0`、`ProductVersion 0.1.0.0`） |
| Electron 版本 | 45.6.1（Chromium 156.0.8078.129） |
| 安装包 | `VibeHealth-Setup-0.1.0-x64.exe`，112,510,021 字节 |
| 安装包 SHA256 | `793cc3b3780b7bf407e70c10c38640abc908f2d65ae2a28edd1cebe2c092dee2` |
| 安装后的 `VibeHealth.exe` SHA256 | `3442a27a97a31d338ee35c447f6149718f51514bb8453e11e2201eb944204147`（与 `dist/win-unpacked` 里的同一个文件相同） |
| 测试账号的环境 | 管理员账号，**UAC 被关闭**，会话本身是提升权限的 |
| 显示器 | 两台，都是 150% 缩放：主屏 3840×2160，副屏 2304×1296 在主屏左侧；任务栏在主屏底部 |
| 证据目录 | `docs/vibehealth/release/evidence/qa/`（下文只写文件名）；构建与回归证据在 `evidence/build/`、`evidence/smoke/`、`evidence/regression/`；草稿 Release 的 API 读回与推送命令的输出在 `evidence/release/` |

证据里的本机账户目录名与计算机名已换成 `<user>`、`<machine>`，其余内容原样保留。

## 2. 怎么测的，以及这个测法说明不了什么

- **不需要管理员权限这件事，是用受限令牌证明的。** 本机 UAC 关闭，看不到「弹不弹 UAC」。所以安装、卸载和多数启动都用 `runas /trustlevel:0x20000` 完成，并采样进程令牌：安装器（59 次采样）与卸载器（2 次采样）的读数一致——`administrators=deny-only; hasRestrictions=1`（`12-reinstall-token.json`、`11-uninstall-token.json`）。也就是说它们不是靠管理员权限装上、跑起来的。**「UAC 提示不出现」这一条本身没有被观察到。**
- **不发送真实鼠标键盘。** 需要操作界面的地方有三种做法：经调试端口让页面走自己的事件处理（`release/qa/drive.cjs`）；向安装器窗口发送窗口消息（`release/qa/wizard.ps1`）；由安装器的「运行 VibeHealth」把程序启动起来。所以托盘的左右键点击、鼠标悬停时的穿透切换没有真的点过。
- **不截屏。** 安装器页面用 `PrintWindow` 取窗口自身内容；桌宠页面用调试端口取页面自身内容。
- **机器已还原。** 测试结束后安装、快捷方式、卸载条目、用户数据目录、我放的旧版数据夹具都不在了，与安装前的快照逐项相同（`01-before-install.json`、`23-after-cleanup.json`）。被删除的只有本次测试生成的东西。

## 3. 验收矩阵

结论只有四种。**PASS＊** 表示预期成立，但有没覆盖到的部分或保留意见，见表后的注。

### A. 安装

| ID | 测试 | 结论 | 证据 |
|---|---|---|---|
| WIN01 | 全新安装不需要管理员 | PASS＊¹ | `02-install-launch.json`、`02-after-install.json`、`12-reinstall-token.json` |
| WIN02 | 可以自选安装路径 | PASS | 图形向导的「选定安装位置」页；把路径改成 `…\Programs\VibeHealth QA Test` 后确实装到了那里：`17-wizard-02-directory.png`、`17-after-wizard.json` |
| WIN03 | 开始菜单快捷方式能打开程序 | PASS | `02-after-install.json`（目标、工作目录、应用标识）；经快捷方式启动：`13-shortcut-launch.json`、`13-running-from-shortcut.json` |
| WIN04 | 桌面快捷方式能打开程序 | PASS | `13-desktop-shortcut-launch.json`、`13-running-from-desktop-shortcut.json` |
| WIN05 | 图标与发布者信息正确 | PASS＊² | `02-after-install.json`（`company=zianai`，发布者 `zianai`，快捷方式图标指向 exe）；`evidence/build/verify-runtime-run6.txt`（exe 里的 6 个图标逐个来自 `assets/icon.ico`） |
| WIN06 | 重复运行安装器 | PASS＊³ | 程序关闭时：`12-after-reinstall.json`；程序运行时安装器先让它正常退出再装，设置保留：`14-reinstall-while-running-launch.json`、`14-after-reinstall-while-running.json`、`14-state-after-reinstall.json` |
| WIN07 | 磁盘不足、安装被打断 | PASS＊⁴ | 启动静默安装 4 秒后结束安装器：`15-interrupted-note.txt`；之后程序目录、快捷方式、卸载条目、用户数据完好，程序照常启动：`15-after-interruption.json`、`15-launch-after-interruption.txt` |

### B. 运行

| ID | 测试 | 结论 | 证据 |
|---|---|---|---|
| WIN08 | 首次启动 | PASS | `03-state-first-launch.json`（默认设置）、`04-running.json`（桌宠窗口在主屏右下角，置顶、无边框；托盘宿主窗口存在） |
| WIN09 | 单实例 | PASS | 程序运行时再启动一次：新进程自行退出，进程集合没变，桌宠被叫出来：`09-after-second-instance.json` |
| WIN10 | 托盘左键 | NOT_RUN | 没有点击托盘。它调用的 `showPet()` 经「第二次启动」验证过：`09-after-second-instance.json` |
| WIN11 | 托盘右键菜单 | NOT_RUN | 没有点击托盘。打包版自检直接调用了菜单项（`app-tray`）：`evidence/smoke/packaged-selftest-result-run6.json` |
| WIN12 | 右键桌宠出面板，位置正确 | PASS＊⁵ | `08-contextmenu-dispatch.json`、`08-panel-open.json`：面板 390×501，在人物左侧，底边贴着工作区底边（2088），整块在主屏工作区内，可交互、置顶 |
| WIN13 | 透明窗口与鼠标穿透 | PASS＊⁶ | `04-running.json`（桌宠窗口是分层窗口，带 `WS_EX_TRANSPARENT`）；命中区域的计算在打包版自检里（`hit-area`、`panel-edge`） |
| WIN14 | 避免打扰（隐藏与恢复） | PASS＊⁷ | 从快速面板隐藏后桌宠窗口消失，第二次启动后恢复：`09-hidden.json`、`09-after-second-instance.json` |
| WIN15 | 安静模式 | PASS | `09-quiet-sample1.json`、`09-quiet-sample2.json`（4 秒内剩余计时不变，姿态变为静止）；重启后仍是安静：`10-state-after-relaunch.json` |
| WIN16 | 退出 | PASS＊⁸ | 经快速面板的「退出」通道退出：4 个进程在 0.9 秒内全部结束：`24-quit-check.json`；从桌宠页面发起的退出被拒绝，程序继续运行：`06-quit-from-pet.txt` |
| WIN17 | 提醒的操作 | PASS＊⁹ | 看出远、推迟、跳过三种都在安装版上真的等到提醒后操作过，见第 4 节 |
| WIN18 | 设置在重启后保留 | PASS | `05-after-settings.json`、`06-state-after-relaunch.json`（`eyeIntervalMin` 改成 45，重启后仍是 45） |
| WIN19 | 开机启动 | PASS | 开启后 `HKCU\…\Run` 出现 `com.vibehealth.app = "…\VibeHealth.exe"`：`05-after-settings.json`；关闭后该值被移除：`05b-open-at-login-off.json` |
| WIN20 | 睡眠、恢复、锁屏 | NOT_RUN | 没有让这台机器睡眠或锁屏。重启时的收口逻辑只有单元测试覆盖（`test/release/state-store.test.cjs`） |

### C. 数据与升级

| ID | 测试 | 结论 | 证据 |
|---|---|---|---|
| WIN21 | 旧版「护眼精灵」数据被复制，原文件不动 | PASS | 放入夹具后首次启动，设置全部来自夹具；旧文件的 SHA256 前后相同：`18-legacy-fixture.json`、`18-state-after-migration.json`、`18-after-migration.json` |
| WIN22 | 已有设置被保留 | PASS | `12-after-reinstall.json`、`14-state-after-reinstall.json` |
| WIN23 | 损坏的状态文件 | PASS | 写入截断的 JSON 后程序按默认设置启动，读不出来的文件被留底为 `state.json.corrupt-20261206-105056`，内容与写入的相同：`20-corrupt-preserved-state.txt`、`20-state-after-corruption.json` |
| WIN24 | 覆盖安装 | PASS＊³ | 只有同版本重装：设置、窗口位置都保留。窗口位置：`19-position-before-restart.json`、`19-position-after-restart.json` |
| WIN25 | 卸载 | PASS | 静默卸载：`11-after-uninstall.json`；图形卸载：`22-uninstall-wizard-03-finish.png`、`22-after-uninstall-wizard.json`。两种方式下程序目录、卸载条目、快捷方式都被移除，**用户数据目录保留** |
| WIN26 | 卸载后重装能找回数据 | PASS | `12-after-reinstall.json`、`12-reinstall-launch.json` |
| WIN27 | 两个 Windows 用户 | NOT_RUN | 本机没有第二个账号，也没有新建 |

### D. 显示与外壳

| ID | 测试 | 结论 | 证据 |
|---|---|---|---|
| WIN28 | 100% 缩放 | NOT_RUN | 本机两台显示器都是 150% |
| WIN29 | 125% 缩放 | NOT_RUN | 同上 |
| WIN30 | 150% 缩放 | PASS | 桌宠窗口 450×540（逻辑约 300×360 的 1.5 倍），提醒气泡与按钮完整：`04-running.json`、`07-pet-prompt.png`、`07-pet-rest.png` |
| WIN31 | 200% 缩放 | NOT_RUN | 同 WIN28 |
| WIN32 | 两台显示器、缩放相同 | PASS＊¹⁰ | 桌宠在主屏右下角、任务栏上方，面板在主屏工作区内：`08-panel-open.json` |
| WIN33 | 两台显示器、缩放不同 | NOT_RUN | 同 WIN28 |
| WIN34 | 任务栏在不同边 | NOT_RUN | 没有改动本机任务栏 |
| WIN35 | 改变分辨率 | NOT_RUN | 没有改动本机分辨率 |

### E. 安全、隐私与发布

| ID | 测试 | 结论 | 证据 |
|---|---|---|---|
| WIN36 | `npm audit` | PASS | 0 个严重、1 个高危（只在构建工具里，本构建路径不执行）、11 个中危，逐条解释见 `ELECTRON-SECURITY-REVIEW.md` 第 4 节：`evidence/npm-audit-final.json` |
| WIN37 | 渲染进程配置 | PASS | 打包版自检逐窗核对 4 扇窗口的配置：`evidence/smoke/packaged-selftest-result-run6.json`（`release-hardening`）；实测渲染进程的完整性级别是 Untrusted：`04-running.json` |
| WIN38 | IPC 发送方校验 | PASS | 打包版自检（`release-ipc`）；安装版上的真实拒绝：桌宠页面打开设置被拒（见第 6 节）、`06-quit-from-pet.txt` |
| WIN39 | 远程导航与外部地址 | PASS | 打包版自检（`navigation + new window denied x3`）；代码里没有 `shell.openExternal`（T-013 的契约测试 UI31、UI32） |
| WIN40 | 网络观察 | PASS | 不带调试端口、从启动前 4 秒到运行 75 秒，609 次采样，4 个进程 **0 个 TCP/UDP 端点**：`13-network-observation.json`；同一观察器的阳性对照看到了调试端口的监听：`13b-observer-positive-control.json` |
| WIN41 | 发布校验和 | PASS | 本地安装包的 SHA256 如第 1 节；测的就是这个文件。草稿 Release 上同名附件的 SHA256 经 API 读回，与本地一致：`evidence/release/draft-release-api.json`（注 11 已解决） |
| WIN42 | 草稿 Release | PASS | 2026-12-06 用 `gh release create` 建成草稿预发布（没有走草稿工作流，没有发布）：`draft: true`、`prerelease: true`，标签 `v0.1.0`，三个附件都已上传；未登录访问 Release 列表返回空。`evidence/release/`。没有测到的：工作流构建的那一份安装包、点「Publish」这一步 |

统计：PASS 21 项，PASS＊ 11 项，FAIL 0 项，BLOCKED 0 项，NOT_RUN 10 项。

**注**

1. 「不需要管理员权限」由受限令牌下的安装证明；「不弹 UAC」在本机观察不到。
2. 安装包与 exe 的图标是 `assets/icon.ico`；运行时的托盘图标是代码画的另一个图。用哪个由产品负责人定（T-015 决策 14）。
3. 只有同一个版本的重装。从旧版本升级没有条件测。
4. 只在安装开始 4 秒后打断了一次，而且是同版本重装（文件相同）。磁盘不足没有测。
5. 右键事件是在页面里派发给应用自己的处理函数的，不是真的用鼠标右键。
6. 窗口样式是实测的；鼠标移到人物上时从穿透切换到可点，这一步只有打包版自检覆盖，没有移动真实鼠标。
7. 隐藏走的是快速面板，恢复走的是「第二次启动」。托盘菜单的「出来一下」调用的是同一个 `showPet()`，但没有点过。
8. 退出走的是快速面板的退出通道。托盘菜单的「退出」调用的是同一个 `quitApp()`，但没有点过。
9. 「开始休息」「推迟」「跳过」实测；「当天不再提醒」这类操作只在打包版自检里覆盖。
10. 两台显示器缩放相同，程序只在主屏上验证过；副屏存在但没把桌宠拖过去。
11. GitHub Release 附件的校验和要等草稿建好后核对。**2026-12-06 已核对**：草稿 Release 上三个附件的 SHA256 经 API 读回，与上传的本地文件一致，所以 WIN41 不再带保留意见（`evidence/release/`）。

## 4. 安装版上的提醒流程（WIN17）

把用眼间隔设到允许的最小值 5 分钟，然后真的等提醒出现。

| 时间 | 发生了什么 | 证据 |
|---|---|---|
| 10:16:58 | 计时开始，剩余 300 秒 | `07-interval-5min.json` |
| 10:22:00 | 提醒出现：`phase=prompt`，气泡「陪我看一会儿远处吧。」，三个操作 | `07-prompt-detected.txt`、`07-state-at-prompt.json`、`07-pet-prompt.png` |
| 10:22:28 | 选「看 20 秒」：`phase=resting`，气泡「看着远处就好。」倒计时 20 | `07-start-rest-result.json`、`07-pet-rest.png` |
| 10:22:49 | 休息结束，回到 `idle` | `07-state-after-rest.json` |
| 10:27:52 | 第二次提醒；选「过 5 分钟」：气泡「好，我等你。」，计时重置为 300 秒 | `07b-log.txt`、`07b-postpone-result.json`、`07b-after-postpone-timer.json` |
| 10:32:55 | 第三次提醒；选「这回先不用」：气泡「好呀。我在这儿。」，计时重置为 300 秒 | `07b-log.txt`、`07b-skip-result.json`、`07b-after-skip-timer.json` |

三次间隔分别是 5 分 02 秒、5 分 03 秒、5 分 03 秒（采样每 2 秒一次）。

## 5. 没有执行、发布前需要人来做的事

下面这些本机做不了，或者不该由自动工具替人做。请在一台干净的机器上照着点一遍：

1. **Windows 10 22H2 x64**：全新安装、启动、提醒、卸载各走一遍。这是支持范围里声明的平台，目前零证据。
2. **一台开着 UAC 的普通（非管理员）账号**：确认安装、开机启动、卸载全程不弹 UAC，也不要求管理员密码。
3. **托盘**：左键把桌宠叫出来；右键菜单里「安静一会儿」「先躲起来」「打开 VibeHealth」「设置」「退出」逐个点一遍。
4. **鼠标**：右键桌宠出面板；把桌宠拖到副屏和屏幕四角；鼠标移到人物上时能点、移到空白处时点穿到后面的窗口。
5. **缩放 100%、125%、200%**，以及两台显示器缩放不同的情况：看气泡、面板、主窗口有没有被裁切或跑到屏幕外。
6. **睡眠、合盖、锁屏再回来**：计时不应把离开的时间算进去；离开时若正有提醒，回来后不应凭空多出一段。
7. **第二个 Windows 用户**：各自的数据互不可见。
8. **从旧版本升级**：要先有一个旧版本的安装才能测，0.1.0 是第一个版本，留到下一个版本。

## 6. 过程里发现的事

- **安装包里的公司名曾经是 `GitHub, Inc.`**。这是上游 `electron.exe` 自带的字符串，`package.json` 没有 `author` 时 electron-builder 不会覆盖它。已改为 `author: "zianai"` 并重新构建（T-015 决策 8）。现在文件属性里的公司名、卸载条目里的发布者都是 `zianai`。
- **两个工作流原本会在 GitHub 上第一次运行就失败。** 在本地用「全新签出」的副本模拟工作流时发现：GitHub 的 Windows runner 签出时把 LF 转成 CRLF，`test/companion/policy-templates.test.cjs` 钉死的那两份数据文件 sha256 就对不上了（`evidence/ci/b2-npm-test.txt`）。已改为在签出之前固定 `core.autocrlf false`，再模拟两遍，从 `npm ci` 到两项核对都通过（`evidence/ci/`）。工作流本身仍然没有在 GitHub 上实际运行过；详见 `WINDOWS-PACKAGING.md` 第 5 节（T-015 决策 20）。
- **草稿工作流写出的 `SHA256SUMS.txt` 原来是 CRLF**，`sha256sum -c` 会因为文件名里多了一个 `\r` 而校验失败。在本地原样执行那一步时发现，已改为 LF 结尾（T-015 决策 21）。
- **打包版自检有一处偶发失败，没有修。** 刚构建出来、第一次运行的程序跑 `--selftest`，4 次里有 1 次失败在 `panel eye row: —`（自检读快速面板的状态行时读到了占位符）；已经在磁盘上放了一阵的构建上重跑 14 次全部通过。原因没有稳定复现，最可能是时序。本任务实测并归档的那个安装包的自检是通过的；证据里失败的那一次原样保留（`evidence/ci/`，T-015 决策 22）。
- **版本信息里留着上游的 `SquirrelAwareVersion = 1`**。本项目用 NSIS，没有任何代码读它；去掉它要在构建后改写 exe 的资源段，不值得，保留并如实记录（T-015 决策 17）。
- **安装器会问「为哪位用户安装该应用？」**。这是 electron-builder 辅助安装器的固定页面，默认选中「仅为我安装」；选「所有用户」才会请求管理员权限。没有为 0.1.0 另写脚本去掉它。
- **卸载条目里没有「安装位置」和「安装日期」**。所以「应用和功能」里不显示安装日期。electron-builder 的 NSIS 模板没有写这两个值，0.1.0 不处理。
- **程序开着时执行静默安装**，安装器会让它正常退出（退出时写了状态文件），再继续安装。
- **图形卸载的欢迎页点「下一步」后直接开始卸载**，没有第二道确认。
- **完成页的左侧插图是 electron-builder 的默认图**，不是品牌图。外观事项，是否替换由产品负责人定。
- **越权调用在安装版上确实被拒绝**：从桌宠页面要求打开设置，返回 `settings:open 不接受来自 pet 的调用`（真实界面里只有快速面板会这样调用）；从桌宠页面要求退出，返回 `app:quit 不接受来自 pet 的调用`，程序继续运行。

### 关于过程本身的两点说明

- 10:51 到 10:55 之间，我的测试工具因为按进程名过滤时写错了名字，没有认出卸载器的窗口，先后打开了两个没人操作的卸载向导。10:55 检查时发现程序目录已经被卸掉了，**我没有记录到是谁或什么确认了那两个窗口**，可能是当时在电脑前的人。这一段不作为任何结论的依据；图形卸载的结论来自之后重装后、有人逐步操作并留证的那一次（第 3 节 WIN25）。
- 篡改测试留下了一个已经终止的进程对象（映像是那份被篡改的副本，PID 41024，0 个线程、0 个句柄）。它不占用任何文件，临时副本已经删除；检查脚本把它单独列在 `deadProcessObjects` 里，不计作程序在运行。
