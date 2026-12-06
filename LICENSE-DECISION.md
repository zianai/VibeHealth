# 许可证与公开发布决定（待产品负责人填写）

状态：**尚未决定。公开发布（Publish）在此项决定之前为 BLOCKED。**

本文件只是把需要决定的事、已知的事实和各个选项摆在明处。构建、安装测试和 Draft Pre-release 不受影响，可以照常进行；但在下面「决定」一栏填好之前，GitHub 上的草稿不应发布。

## 1. 为什么要这份文件

任务包 `docs/06-LEGAL-PRIVACY-AND-RELEASE-GATES.md` 与 `docs/08-CODEX-PROMPT.md` 第 G 节写明：

- 不替产品负责人选择 MIT 或其他许可证；
- 仓库元数据显示没有许可证时，建立本文件，并把最终公开发布标为 BLOCKED；
- 代码许可证、第三方资产权益、签名状态、Windows 10 支持状况、确切的安装包 SHA256、Release Notes，都要在手动发布草稿之前确认。

## 2. 已核实的事实（2026-12-06）

| 事实 | 来源 |
|---|---|
| 仓库 `zianai/VibeHealth` 是公开仓库 | GitHub API：`"visibility": "public"` |
| 仓库没有许可证：GitHub 没有检测到任何 license 文件，`package.json` 也没有 `license` 字段 | GitHub API：`"license": null`；`package.json` |
| 仓库里没有 `LICENSE`、`COPYING` 之类的文件 | 文件清单 |
| 远端没有任何 release 与 tag | GitHub API：`releases: []`、`tags: []` |
| 人物立绘与由它改出的姿态图是产品负责人提供的；仓库里没有来源或授权记录 | `docs/vibehealth/phase01/BASELINE-AUDIT.md` 的 ASSET-01、U10 与 §10；T-001 记录 |
| `assets/icon.ico` 是产品角色的头像，自仓库初始快照就在，此前没有被任何代码引用；本次发布把它用作安装包与 exe 的图标 | `git log 581e074`；`package.json` 的 `build.win.icon` |
| 说话用的字体是霞鹜文楷 Medium 的子集，SIL OFL 1.1 带一条附加许可；许可全文随应用分发 | `src/fonts/OFL.txt`、`src/fonts/manifest.json` |
| 构建未签名：没有配置任何证书 | 构建日志（四处「未配置代码签名证书，跳过签名」） |

## 3. 需要决定的事

### 3.1 源代码许可证

| 选项 | 含义 | 需要知道的 |
|---|---|---|
| MIT | 允许任何人以几乎不受限的方式使用、修改、再分发代码，只需保留版权与许可声明 | 任务包的建议项，前提是产品负责人愿意让代码被广泛复用。只覆盖代码，不会自动覆盖立绘、图标、字体 |
| 其他开源许可证（Apache-2.0、BSD、GPL 系列等） | 各自的条款 | Apache-2.0 带专利授权条款；GPL 系列要求衍生作品同样开源 |
| 保留所有权利（proprietary / all-rights-reserved） | 仓库公开可见，但默认不授予任何使用、修改、再分发的权利；需要另行写出条款 | 代码放在公开仓库不等于授权他人使用。要明确写下「保留所有权利」，避免含糊 |

**决定（待填写）：** ____________________

### 3.2 第三方资产能否随安装包再分发

| 资产 | 来源（按仓库记录） | 能否再分发 |
|---|---|---|
| 人物立绘与姿态图（`src/poses/`，打进安装包的 8 个文件） | 产品负责人提供；其余姿态由工具从站立图改出 | **待确认**：是否拥有或已获得作者的再分发授权 |
| 应用图标 `assets/icon.ico` | 仓库初始快照（`581e074`），画面是产品角色 | **待确认**：同上 |
| 主窗口里的鲸尾标记 `app/assets/whale-tail.svg` | Phase 05 交付包（Quiet Atelier 视觉基线） | **待确认** |
| 霞鹜文楷 Medium 子集（`src/fonts/lxgw-wenkai-medium.woff2`） | [LXGW/LxgwWenKai](https://github.com/lxgw/LxgwWenKai) v1.530，SIL OFL 1.1 | 可以，条件见 `THIRD-PARTY-NOTICES.md`：保留许可全文；保留字体名的子集只能作为网页字体随应用投递，不能当桌面字体包分发 |
| Electron 45.6.1（含 Chromium、Node.js） | Electron 官方发行包，MIT 及 Chromium/Node 的各项许可 | 可以；`LICENSE.electron.txt` 与 `LICENSES.chromium.html` 随应用分发 |

**决定（待填写）：** ____________________

### 3.3 应用图标

安装包、快捷方式与 exe 用的是角色头像（`assets/icon.ico`）；运行时的托盘与窗口图标是代码画的鲸尾圆标（`electron/icon.cjs`）。两者目前不一致。任务包要求图标来自「经产品负责人批准的现有品牌资产」，不发明新标志。

- [ ] 沿用角色头像作为应用图标
- [ ] 改用鲸尾圆标（可以从 `electron/icon.cjs` 生成多尺寸 ico，改完要重新构建、重算 SHA256、重做安装测试）
- [ ] 其他：____________________

### 3.4 签名

- [ ] 本次 Beta 不签名，接受 Windows SmartScreen 的「未知发布者」提示，并在 Release Notes 里如实说明
- [ ] 先取得代码签名证书再发布（证书只放在 GitHub Actions 的 secrets 里，不进仓库）

### 3.5 Windows 10

Windows 10 家庭版 / 专业版已于 2025-10-14 结束常规支持。本次只在 Windows 11 上做过实机测试；Windows 10 22H2 **没有实测**。

- [ ] 接受「Windows 10 为兼容目标、未实测」，并在 Release Notes 里写明
- [ ] 等 Windows 10 22H2 的实机测试完成之后再发布

### 3.6 发布前逐项确认

- [ ] 源代码许可证已定（3.1）
- [ ] 资产再分发权利已确认（3.2）
- [ ] 应用图标已定（3.3）
- [ ] 签名状态已确认（3.4）
- [ ] Windows 10 的说法已确认（3.5）
- [ ] Release Notes 与实际一致：没有未经验证的「已实测」说法
- [ ] 草稿附件的安装包要么就是本机实测过的那一份（SHA256 `793cc3b3780b7bf407e70c10c38640abc908f2d65ae2a28edd1cebe2c092dee2`），要么是工作流另行构建的（构建不可复现，哈希会不同）。后一种情况下，上传前要对**那一份**重新做 `verify:package`、`verify:runtime` 与打包版自检，并确认 `SHA256SUMS.txt` 与附件一致
- [ ] 已阅读 `docs/vibehealth/release/WINDOWS-QA.md`，接受其中未通过或未测试的条目
- [ ] 发布者名称已确认（3.7）
- [ ] `test/companion/integration.test.cjs` 那处断言的修改已确认或否决（T-015 决策 6）

### 3.7 发布者名称与版权署名

安装包里 `package.json` 的 `author` 目前写的是仓库所有者的 GitHub 账号名 `zianai`。它成为 exe 文件属性里的公司名、卸载条目里的发布者，以及 electron-builder 默认生成的版权行「Copyright © 2026 zianai」。这样写是因为不写的话，上游 `electron.exe` 自带的「GitHub, Inc.」会原样留在安装包里（T-015 决策 8）。它不是对版权归属的法律表态。

- [ ] 沿用 `zianai`
- [ ] 改成别的名称或法人：____________________（改 `author` 后要重新构建、重算 SHA256、重做安装测试）

## 4. 决定之后

把上面的决定写回这里（注明日期），并据此更新：

- 根目录加 `LICENSE` 文件，或在 `package.json` 的 `license` 字段写明（开源许可证时）；
- `README.md` 与 Release Notes 里关于许可证的说法；
- `THIRD-PARTY-NOTICES.md` 里资产一栏的「能否再分发」；
- `docs/vibehealth/phase01/DECISIONS.md` 的 ASSET-01。
