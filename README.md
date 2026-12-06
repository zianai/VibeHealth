# VibeHealth

一只待在屏幕角落的桌宠。它大部分时间只是呼吸、偶尔伸懒腰或打个盹。用眼到点了，它揉揉眼睛，说一句「陪我看一会儿远处吧。」你可以看 20 秒，也可以过一会儿，或这回先不用。它不记账，也不指责。

打开应用，你看到的还是这只桌宠。健康规则和电脑状态感知已经写在仓库里，还没有接到启动路径上，所以现在的行为跟以前一样。

窗口做法参考了 [DesktopMascot](https://github.com/dazhupeiqi/DesktopMascot)：透明、置顶、托盘、拖动、点空白处穿透。桌宠用的是这套蓝发鲸尾的立绘，文案和提醒是这里自己的，没有使用那个仓库的皮肤或 Live2D 模型。

她说话用的字是 [霞鹜文楷](https://github.com/lxgw/LxgwWenKai) 的一份子集（SIL OFL 1.1，许可在 `src/fonts/OFL.txt`）：只带界面上用到的两百多个字，所以才 47KB。文案里新用到表外的字时 `npm test` 会报出来，照 `tools/build-font.cjs` 开头的说明重切一次。

## 现在会做的事

- **待着**：待机、伸懒腰、打盹。拖动换位置，点一下它会应一声；右键出面板，里面有「现在就休息一下」「安静一会儿」、设置、躲起来和退出。
- **望远**：默认 20 分钟一次，看远处 20 秒。间隔、休息时长、推迟时长都能改。
- **起身、喝水**：默认关着。打开后按你设的间隔轻轻问一句，不用打卡。
- **睡前**：默认 23:00。到点后两小时内说一次，可以当天关掉。
- **安静**：托盘、右键面板或设置里一键暂停。暂停时计时也停，不会把开会的时间算进去。

合上电脑、睡眠超过一分钟，这段时间不算用眼。

这不是医疗器械。键鼠活动也不会被当成久坐或真实用眼。

## 仓库里还有什么

`npm start` 仍走原来的桌宠入口。下面三套只出现在测试里：

- [`src/health/`](src/health/) Health Engine：规则、暴露计时、事件契约。医学数字还没独立审核，release 模式不展示出处数值。
- [`src/context/`](src/context/) Context Engine：把空闲、锁屏、休眠等信号收成信封。空闲的两个档位 2026-12-05 在 Windows 上实测过；锁屏与休眠还没有实机证据。
- [`src/companion/`](src/companion/) Companion Agent：决定此刻提不提、提哪一条、哪几条并成一条，只在真的显示出来之后才向上游回执。只读上游给的候选和一份快照；时长都是没验证过的 UX 候选；模型建议默认关闭且只有合成实现。

更完整的说明在 [`docs/vibehealth/`](docs/vibehealth/)：

- [产品需求](docs/vibehealth/phase01/PRD.md)
- [Health Engine 规格](docs/vibehealth/phase02/ENGINE-SPEC.md)
- [Context Engine 规格](docs/vibehealth/phase03/CONTEXT-SPEC.md)
- [Companion Agent 设计](docs/vibehealth/phase04/AGENT-SPEC.md)、[验收矩阵](docs/vibehealth/phase04/ACCEPTANCE.md)、[Phase 05 交接](docs/vibehealth/phase04/PHASE05-HANDOFF.md)

## 运行

需要 Node.js 22.12 以上（`electron` 包的要求），Windows 10 以上的 64 位系统（带 WebView2）。Electron 44 起不再提供 32 位版本。

```bash
npm install
npm test
npm start
```

Electron 的二进制在**第一次运行时**才下载到 `node_modules`（`npm start`、`npm run selftest` 或任何 `npx electron …` 都会触发），下载内容会用 `electron` 包自带的 `checksums.json` 校验。如果下载很慢或中断，可以设 `ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/` 再运行一次。

托盘左键把桌宠叫出来，右键里可以安静、隐藏或退出。关掉宠物窗口只是让它躲起来，退出要从托盘选。

位置和设置写在本机的应用数据目录里，不上传。

## 测试

```bash
npm test              # 旧桌宠 31 + Health 107 + Context 53 + Companion 75 + 主界面 50 + 发布 35，共 351
npm run test:legacy
npm run test:health
npm run test:context
npm run test:companion
npm run test:app
npm run test:release
npm run sim:companion # Companion Agent 合成仿真，打印一段虚拟时间线
```

全是 Node 自带的 `node:test`，虚拟时间，不需要先装 Electron。`npm start`、`npm run selftest`、`npm run shot` 会开窗。

## 打包

Windows x64 的 NSIS 安装包用 electron-builder 构建，只做 x64、只带运行时真正读到的文件：

```bash
npm run package:win      # 构建 dist/VibeHealth-Setup-<版本>-x64.exe
npm run verify:package   # 包里的文件与运行时清单逐一对照，再核对 exe 里的 fuse
npm run verify:runtime   # 安装目录里的 Electron 运行时与官方发行包逐文件对照
```

`verify:runtime` 需要 `node_modules/electron/dist` 存在（CI 上用 `npm run install:electron` 显式安装）。直连 GitHub 慢的网络，构建时可以设 `ELECTRON_MIRROR` 与 `ELECTRON_BUILDER_BINARIES_MIRROR`，下载内容仍按包里自带的校验和核对。

发布相关的记录都在 [`docs/vibehealth/release/`](docs/vibehealth/release/)：打包说明、实机验收、Electron 安全审查、Release Notes。隐私说明在 [PRIVACY.md](PRIVACY.md)，许可证与第三方资产的状态在 [LICENSE-DECISION.md](LICENSE-DECISION.md) 和 [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md)。

隔离探测默认立刻退出，不碰系统接口。另一次明确同意才会采样：

```bash
npx electron scripts/context-probe.cjs
npx electron scripts/context-probe.cjs --opt-in
```
