# Phase 05 — 现有视觉资产盘点

状态：只读盘点。2026-12-05 对着当前工作区核对过文件是否存在、是否被引用；**没有做视觉的人工验收**。本阶段这些文件一个都没有改动。

## 1. 角色资源

用户提供的蓝发鲸尾立绘。`src/sprite.js` 的姿态表：

| 姿态 | 用的文件 | 帧数 | 一轮时长 | 说明 |
|---|---|---:|---|---|
| `idle` | `src/poses/sheets/idle.png` | 8 | 2400ms 循环 | 眨眼一次，发梢、鲸尾、裙摆轻微摆动 |
| `drag`、`hop` | 同 `idle` | 8 | 2400ms 循环 | `hop` 整个人上移最多 8px |
| `still` | `src/poses/sheets/still.png` | 6 | 4000ms 循环 | 闭眼，半幅度摆动 |
| `doze`、`sleep` | `src/poses/sheets/sleep.png` | 6 | 5000 / 3500ms 循环 | 躺着，呼吸起伏；从 `poses/norm/sleep.png` 出发生成 |
| `rub` | `src/poses/sheets/rub.png` | 6 | 1200ms 循环 | 揉眼 |
| `look` | `src/poses/sheets/look.png` | 6 | 2800ms 循环 | 远望，第 3 帧眨一次眼 |
| `stretch` | `src/poses/stretch.png` | 1 | 1600ms | **静态**。人直接要求「伸懒腰保持静态」 |
| `stand` | `src/poses/stand.png` | 1 | 1600ms | **静态**。人直接要求「起身保持静态」 |
| `sip` | `src/poses/sip.png` | 1 | 1600ms | 静态，喝水精灵图还没做 |

- 单帧原图八张都在 `src/poses/`，一张未删未改；`src/poses/norm/sleep.png` 是归一化后的趴睡图。
- `src/poses/sheets/stand.png` 和 `stretch.png` 各有 6 帧，但姿态表**没有引用**它们，留档而已。不要因为它们存在就把起身或伸懒腰改回动画。
- 每帧 450×340，桌宠按 225×170 显示。
- 桌宠窗口 300×360。点击只落在看得见的人物像素上（`electron/figure.cjs` 逐像素取轮廓，alpha ≥ 12 算看得见，外圈放宽 4px）。
- 候选的原型用鲸尾圆标占位，不代表新的角色设计。Phase 05B 直接复用上表的文件，不改人物在窗口里的位置和大小。

## 2. 图标

| 项 | 现状 |
|---|---|
| `electron/icon.cjs` | 导出 `trayPng(size)` 和 `circlePng(size)`。鲸尾的几何：双椭圆瓣外倾 30°，加深凹楔和梯形茎，照 `idle.png` 的尾鳍描的 |
| 托盘图标 | `electron/main.cjs` 用 `trayPng(48)`：围裙白圆底加深蓝鲸尾 |
| 设置窗口图标 | 同一个 `trayPng(48)` |
| `circlePng` | 旧的圆脸图标，留在 `icon.cjs` 里可回退，没有在用 |
| `assets/icon.ico` | 139338 字节，`electron/main.cjs` 和 `package.json` 都没有引用。不能当作已验证的应用图标，也没有覆盖它 |
| 原型里的 `design/vibehealth/phase05/prototype/assets/whale-tail.svg` | 367 字节，界面占位和比例参考，不是生产图标 |

待定：候选把品牌标记画成圆角方块，托盘图标是圆底，形状不同（D09）。

## 3. 字体

| 文件 | 大小 | 说明 |
|---|---:|---|
| `src/fonts/lxgw-wenkai-medium.woff2` | 46872 字节 | 霞鹜文楷 Medium 的子集；项目记录是 267 个字符 |
| `src/fonts/glyphs.txt` | 620 字节 | 子集覆盖的字符表 |
| `src/fonts/manifest.json` | 148 字节 | 构建记录 |
| `src/fonts/OFL.txt` | 5265 字节 | SIL OFL 1.1，带一条附加许可 |

- 附加许可：子集化或转成 WOFF / WOFF2 的修改版可以继续用保留字体名，前提是**只作网页字体投递，不作为可安装的桌面字体发布**。不要把这个 woff2 单独拿去当字体包装。
- `tools/build-font.cjs` 从界面文案收集字符表；真正切子集要带原字体路径并调用 fonttools，原字体文件和 Python 工具链都不在仓库里。
- `npm test` 里有字体子集守卫：文案用到的字必须在字符表里、子集是照当前字符表切的。新文案超字会被测试拦下。
- 覆盖情况：PRD §4.3 的四句示例加上「为什么提醒我」「今天概览」等入口文案，共有 28 个字不在子集里（PRD 的落地补充）；原型桌宠气泡那几句话有 3 个字不在（者、始、稍）。
- 主窗口的界面文字用系统字体，不受子集约束。
- `test/bubble-font.test.cjs` 在守着这些。

## 4. 样式与界面文件

本阶段没有改动的现有文件：`src/pet.css`、`src/pet.html`、`src/pet.js`、`src/panel.css`、`src/panel.html`、`src/panel.js`、`src/settings.css`、`src/settings.html`、`src/settings.js`、`src/preview.*`、`src/scheduler.cjs`、`electron/*`。

它们的视觉事实（T-002 至 T-005 的产出）在 `VISUAL-DIFF-T002-T005.md` §1 里。

## 5. 权利与发布

- 角色立绘由用户提供；仓库里没有来源或授权文件（PRD、基线审计的记录）。
- 公开分发之前，要由产品负责人确认立绘的授权范围、修改权、再分发权；确认之前不把素材打包发布到第三方市场。开发可以在本地继续使用。
- 本阶段没有生成替代角色，没有借用其他 IP 的角色，没有引入许可证未核实的素材。

## 6. 人工审核状态

`T-002-pose-anim`、`T-003-ui-theme`、`T-004-interaction`、`T-005-bubble-theme` 现在都是 `awaiting-human-review`。本盘点不替代这些任务的现场验收，也不把它们的视觉结果当作已经批准的基线（PD-14）。
