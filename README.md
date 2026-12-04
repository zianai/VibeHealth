# VibeHealth · 护眼精灵

一只待在屏幕角落的桌宠。它大部分时间只是呼吸、偶尔伸懒腰或打个盹。用眼到点了，它揉揉眼睛，说一句「陪我看一会儿远处吧。」你可以看 20 秒，也可以过一会儿，或这回先不用。它不记账，也不指责。

VibeHealth 是仓库名。打开应用，你看到的还是护眼精灵。健康规则和电脑状态感知已经写在仓库里，还没有接到启动路径上，所以现在的行为跟以前一样。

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

`npm start` 仍走原来的桌宠入口。下面两套只出现在测试里：

- [`src/health/`](src/health/) Health Engine：规则、暴露计时、事件契约。医学数字还没独立审核，release 模式不展示出处数值。
- [`src/context/`](src/context/) Context Engine：把空闲、锁屏、休眠等信号收成信封。真实操作系统探测还没跑过。

更完整的说明在 [`docs/vibehealth/`](docs/vibehealth/)：

- [产品需求](docs/vibehealth/phase01/PRD.md)
- [Health Engine 规格](docs/vibehealth/phase02/ENGINE-SPEC.md)
- [Context Engine 规格](docs/vibehealth/phase03/CONTEXT-SPEC.md)

## 运行

需要 Node.js 18 以上，Windows 10 以上（带 WebView2）。

```bash
npm install
node node_modules/electron/install.js
npm test
npm start
```

`install.js` 会把 Electron 放到 `node_modules`。如果下载中断，可以设 `ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/` 再执行一次。

托盘左键把桌宠叫出来，右键里可以安静、隐藏或退出。关掉宠物窗口只是让它躲起来，退出要从托盘选。

位置和设置写在本机的应用数据目录里，不上传。

## 测试

```bash
npm test              # 旧桌宠 31 + Health 107 + Context 53
npm run test:legacy
npm run test:health
npm run test:context
```

全是 Node 自带的 `node:test`，虚拟时间，不需要先装 Electron。`npm start`、`npm run selftest`、`npm run shot` 会开窗。

隔离探测默认立刻退出，不碰系统接口。另一次明确同意才会采样：

```bash
npx electron scripts/context-probe.cjs
npx electron scripts/context-probe.cjs --opt-in
```
