# 第三方声明

VibeHealth 0.1.0 的 Windows 安装包里带了什么、各自来自哪里、依据什么许可。只记录仓库和官方来源能证实的事实；证实不了的写「待确认」。

安装包里有哪些文件、各自属于谁，按类列在 `docs/vibehealth/release/BASELINE-AUDIT.md` 第 4 节；逐个文件的清单由 `release/runtime-inventory.cjs` 导出。可以用下面这条命令核对安装目录里的内容：

```bash
npm run package:win && npm run verify:package
```

## 1. 随应用分发的第三方组件

### Electron 45.6.1

- 来源：Electron 官方发行包 `electron-v45.6.1-win32-x64.zip`（<https://github.com/electron/electron/releases/tag/v45.6.1>），sha256 `e7677a96d51a3c6f4eb6b3d9fc68600f50720e31b9d9ce2f5afab1bbe091348d`，与 npm 包 `electron@45.6.1` 自带的 `checksums.json` 一致。
- 许可：MIT（Electron 本体）；内含的 Chromium、Node.js、FFmpeg、ICU、Vulkan / SwiftShader、DirectX Shader Compiler 等各自适用其许可证。
- 随应用的许可文件：安装目录下的 `LICENSE.electron.txt` 与 `LICENSES.chromium.html`（Chromium 及其第三方组件的完整声明）。
- 相对官方发行包的改动：`electron.exe` 改名为 `VibeHealth.exe`，并由 electron-builder 写入了应用图标、版本信息、`app.asar` 的完整性校验值，翻转了 fuse 状态位（见 `docs/vibehealth/release/ELECTRON-SECURITY-REVIEW.md` 第 3 节）；PE 头里只有描述资源段的 7 个字段随之改变。其余 70 个运行时文件逐字节与官方发行包相同，`VibeHealth.exe` 的每一处差别也都核对过出处（`npm run verify:runtime`；结果在 `docs/vibehealth/release/evidence/build/verify-runtime-run6.txt`）。

### 霞鹜文楷（LXGW WenKai）Medium 子集

- 文件：`src/fonts/lxgw-wenkai-medium.woff2`（在 `app.asar` 里），只含界面文案用到的字符（字符表见 `src/fonts/glyphs.txt`）。
- 来源：[LXGW/LxgwWenKai](https://github.com/lxgw/LxgwWenKai) v1.530 的 Medium 字重，由 `tools/build-font.cjs` 用 fonttools 切出子集。
- 版权：Copyright 2021–2026 LXGW；Copyright 2020 The Klee Project Authors。
- 许可：SIL Open Font License 1.1，带一条附加许可——保留字体名的子集化或 WOFF/WOFF2 转换版本可以继续使用保留字体名，前提是只作为网页字体投递，不作为可安装的桌面字体发布。许可全文在 `src/fonts/OFL.txt`，随应用一起分发。
- 使用方式：仅由应用界面通过 CSS `@font-face` 加载。请不要把它从安装包里取出来当作桌面字体包分发。

## 2. 产品负责人提供或出自本项目设计的资产

| 资产 | 安装包里的位置 | 来源 | 许可与再分发 |
|---|---|---|---|
| 人物姿态图 8 个文件（`idle`、`still`、`sleep`、`rub`、`look` 五张精灵图与 `stretch`、`stand`、`sip` 三张单帧） | `app.asar` 的 `src/poses/` | 产品负责人提供的蓝发鲸尾立绘；其余姿态由 `tools/make-sheets.js` 从站立图改出（T-001、T-002 记录） | **待确认**。仓库里没有来源或授权记录（`docs/vibehealth/phase01/BASELINE-AUDIT.md` ASSET-01、U10） |
| 应用与安装包图标 `assets/icon.ico` | 写入 `VibeHealth.exe`、安装程序与卸载程序的资源；快捷方式指向它 | 仓库初始快照（`581e074`） | **待确认**。画面是产品角色，推测与立绘同源，但仓库里没有记录 |
| 鲸尾标记 `app/assets/whale-tail.svg` | `app.asar` 的 `app/assets/` | Phase 05 交付包（Quiet Atelier 视觉基线） | **待确认** |
| 托盘与窗口图标（鲸尾圆标） | 不涉及文件：由 `electron/icon.cjs` 在运行时用代码画出 | 本项目代码，照人物自己的尾鳍描的几何图形 | 随代码许可证（见 `LICENSE-DECISION.md`） |
| 提醒文案、界面文字、代码 | — | 本项目 | 随代码许可证 |

这些「待确认」项在产品负责人确认之前，公开发布保持 BLOCKED（`LICENSE-DECISION.md` 第 3.2 节）。

## 3. 没有随应用分发的东西

- **没有任何第三方 JavaScript 库。** 应用没有运行时依赖（`package.json` 没有 `dependencies`）。
- **不包含** Health、Context、Companion 三个引擎的源码、规则表与测试：它们没有接入运行路径，打包白名单只带界面要读的来源登记 `src/health/data/evidence.json`。
- 开发与构建工具只在开发和 CI 上运行，不进安装包：Electron 的 npm 包、electron-builder 26.18.1（MIT）、`@electron/fuses`（MIT）及它们的依赖。

## 4. 参考过的项目

- [DesktopMascot](https://github.com/dazhupeiqi/DesktopMascot)：透明、置顶、托盘、拖动与空白处穿透的窗口做法参考了它。按 T-001 的记录与 `README.md`，没有使用它的皮肤或 Live2D 模型，文案与提醒规则是本项目自己的。代码层面是否有逐句相同的片段**未核验**。

## 5. 「科学依据」页列出的来源（不是随包分发的组件）

「科学依据」页显示的是来源登记表（`src/health/data/evidence.json`）里各条来源的标题、出版方、年份与审核状态，只是书目信息，没有转载任何来源的内容；每条都标着「临床审核待完成」。登记表里的内容不支持任何疗效声明，也不构成医学建议。
