# Phase 05A — 视觉渲染记录

本文件记录的是 T-012 在本机用真实 Chromium 对原型做的渲染。它取代交付包里的 `VISUAL-RENDER-RECORD.md`（那份是交付包作者的声明，原样留在 `package/` 里）。**这是候选基线的渲染，不是人工批准，也不是生产 UI 的一致性证据。**

## 1. 渲染器与命令

| 项 | 值 |
|---|---|
| 引擎 | Electron 45.6.1 自带的 Chromium 156.0.8078.129（内嵌 Node 24.23.0） |
| 系统 | Windows 10.0.26200 x64（本机系统缩放 150%，渲染时强制设备缩放 1） |
| 方式 | 离屏 `BrowserWindow`，`loadFile` 以 `file://` 打开原型，`capturePage` 截图；关闭硬件加速（软件合成） |
| 视口 | 1600×1000，设备缩放 1 |
| 工具 | `design/vibehealth/phase05/tools/render-evidence.cjs`（设计期开发工具，不在运行路径，不新增依赖） |
| 用户数据 | 临时 userData 目录；没有打开应用真实的 `state.json` |

```bash
node node_modules/electron/cli.js design/vibehealth/phase05/tools/render-evidence.cjs \
  --prototype design/vibehealth/phase05/prototype \
  --out design/vibehealth/phase05/visual-evidence \
  --compare docs/vibehealth/phase05/package/design/vibehealth/phase05/visual-evidence
```

最后一次运行：2026-12-04T17:50:52Z（本地 2026-12-05 01:50），退出码 0，约 6 秒。

## 2. 截图与 SHA-256

文件都在 `design/vibehealth/phase05/visual-evidence/`。

| 视图 | 文件 | 尺寸 | 字节 | SHA-256 |
|---|---|---|---:|---|
| Today | `today.png` | 1600×1000 | 257603 | `ebbf8b2930ac8eb4ba571db3b810eaecd633850ce19cec2e6a7c095d2cd65e57` |
| Rhythm | `rhythm.png` | 1600×1000 | 159334 | `979f3392964dc5855500ac76dd8ff0f613303e158ada606761d195cd86e54a21` |
| Evidence | `evidence.png` | 1600×1000 | 156982 | `86537b55bd252eabdb6f59ea10c524f9eef5431fde73ba20497c0d957d0e3931` |
| Settings | `settings.png` | 1600×1000 | 123733 | `a71cda8d148e75e2cf695e32cdefeddf974cb93fb2594272959d3b4e3facbd67` |
| Quick Panel | `quick.png` | 1600×1000 | 348350 | `a225cb014a53e0f7b00862589029d39d4ee1495cb46cc778635ea4588f8e5560` |
| Desktop Companion | `desktop.png` | 1600×1000 | 344771 | `7a0b50e8d84e1799a7cd8fd59b3c94f3942390cb8d90db681b15430118ab8517` |
| 总览（派生） | `overview.png` | 1320×1455 | 269587 | `d0b69cac16f3fc291f6f62212474c2e55e5ff2af9ebf11b62bcf43f6686c4568` |

- 总览图是上面六张截图拼成的一页，再渲染一次得到的派生图。
- `manifest.json`（命令、环境、视口、每个文件的哈希）：SHA-256 `4de22ee772a7c912a02f6c4eb4c6de120deea10286c364bc099eb6e86c0a8f46`。**这就是当前的候选基线 subject，不等于人工批准。**
- `measurements.json`（页面内实测的原始数据）：121697 字节，SHA-256 `1ebedc6623635fec31758703840caabae5296c4baad9d6657fee4cc0b9b2116b`。

被渲染的原型文件（与交付包逐字节一致）：

| 文件 | 字节 | SHA-256 |
|---|---:|---|
| `design/vibehealth/phase05/prototype/index.html` | 15937 | `d03ce1cf94dffb897eda4ef6f9dd5d1017edd77f80aefccee8fcc21a50c4dd8c` |
| `design/vibehealth/phase05/prototype/styles.css` | 19005 | `f30b85323f9b2fce80e252c333a88ad7350f9425497ce7ac3f3c7845c51cd0b2` |
| `design/vibehealth/phase05/prototype/app.js` | 1053 | `b53da064e4aabc88262bd65f61b2e551816e905a897c01ca6ea3eab8732b3aef` |
| `design/vibehealth/phase05/prototype/assets/whale-tail.svg` | 367 | `a109fc9ca2a42a5ef27c20713ba61e6ead560a0da9d8ec1aefc507e198585f08` |

## 3. 可复现性

同一台机器上工具一共完整跑了四次：六张视图截图每一次的字节都完全相同。`manifest.json` 每次不同，只因为它带着生成时间。换一台字体或 Chromium 版本不同的机器，截图的字节会不同，所以这些哈希绑定的是「这台机器、这套字体、这个版本」。

## 4. 与交付包截图的对照

交付包自带七张声称由「Chromium headless via Playwright」渲染的截图（视口相同，1600×1000、缩放 1）。逐张比较，以通道差 ≥ 8 算作「像素不同」：

| 视图 | 不同的像素 | 占比 | 通道绝对差均值 |
|---|---:|---:|---:|
| Today | 176264 | 11.017% | 5.58 |
| Rhythm | 123266 | 7.704% | 3.14 |
| Evidence | 74171 | 4.636% | 3.11 |
| Settings | 86490 | 5.406% | 2.60 |
| Quick Panel | 39369 | 2.461% | 2.00 |
| Desktop Companion | 22060 | 1.379% | 1.12 |
| 总览 | 尺寸不同（交付包 1320×1468，本机 1320×1455），没有比较 | | |

把 Today 的差异画成图（红色为不同像素）之后看得很清楚：

- **每一行文字的字形都不同。** 卡片底色、深蓝卡、页面背景这些纯色区域完全一致。
- **布局随字体变了。** 候选的字体栈把 `Noto Sans CJK SC` 排在第一位，本机没有装（实测），回退到微软雅黑；雅黑的拉丁字母更宽、行框更高。结果是左上角的品牌小字折成两行，页面下半部分整体下移约 15–20 像素，窗口底边的位置也不同。
- 交付包的截图应该是在装有 `Noto Sans CJK SC` 的环境里渲染的。**这是推断**，依据是本机的字体探测和差异的分布；交付包没有记录它用的是哪套字体。

所以：**交付包里的截图不是没有安装 Noto Sans CJK SC 的 Windows 用户会看到的样子。** 审批视觉基线时应当看本机的实际渲染，或者等字体栈定了之后重新渲染。

## 5. 没有做的

- 高 DPI（本机是 150% 缩放）、多屏、不同窗口尺寸下的真实 Electron 窗口。
- 应用运行时的截图（`npm start` / `npm run shot`）：会开真实窗口，本阶段不需要。
- macOS、Linux。
- 交付包截图的来历（谁、在哪台机器、用什么字体渲染的）无法核实。

## 6. 状态

| 项 | 值 |
|---|---|
| 候选基线 subject | `sha256:4de22ee772a7c912a02f6c4eb4c6de120deea10286c364bc099eb6e86c0a8f46`（`manifest.json`） |
| 人工批准 | **pending** |
| 实现侧渲染 subject | 未创建（Phase 05B） |
| 一致性结论 | 无从谈起：还没有被批准的基线，也没有实现 |
