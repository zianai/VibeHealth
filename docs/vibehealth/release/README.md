# 发布工程记录（VibeHealth 0.1.0 — Windows Beta）

任务：T-015（`work/active/T-015-mvp-release-windows/`）。日期：2026-12-06。

## 先看哪一份

| 想知道什么 | 看这里 |
|---|---|
| 这个版本能不能发、还差什么 | `WINDOWS-QA.md` 开头的结论与第 5 节；根目录的 `LICENSE-DECISION.md` |
| 安装包怎么构建、配置每一项为什么这样写 | `WINDOWS-PACKAGING.md` |
| 实机测试做了哪些、没做哪些、证据在哪 | `WINDOWS-QA.md` |
| Electron 升级与安全加固的审查 | `ELECTRON-SECURITY-REVIEW.md` |
| 动工之前工程是什么样、本任务改了什么 | `BASELINE-AUDIT.md` |
| 给用户看的发布说明 | `RELEASE-NOTES-v0.1.0.md` |
| 隐私、许可证、第三方资产 | 根目录的 `PRIVACY.md`、`LICENSE-DECISION.md`、`THIRD-PARTY-NOTICES.md` |
| 为什么这样决定 | `work/active/T-015-mvp-release-windows/decisions.md` |
| 两个 GitHub 工作流能不能用、凭什么这么说 | `WINDOWS-PACKAGING.md` 第 5 节；`evidence/ci/README.txt` |
| 产品负责人给的任务包（原样） | `package/` |
| 原始证据 | `evidence/`（`build/`、`smoke/`、`regression/`、`qa/`、`ci/`、`npm-audit-*.json`） |

## 一句话现状

安装包已经在本机构建出来并在 Windows 11 上装起来用过；自动化能覆盖的验收项都通过。2026-12-06 按产品负责人的指示把整棵工作区做成快照提交 `52aa44b`，推到独立分支 `release/v0.1.0` 并打了标签 `v0.1.0`，用 `gh release create` 建成了草稿预发布，上传了实测过的本地安装包、`SHA256SUMS.txt` 与 Release Notes，三个附件的 SHA256 经 API 核对与本地一致（`WINDOWS-QA.md` 的 WIN42；`evidence/release/`）。草稿没有发布。同日稍后按产品负责人的指示把 `main` 快进到同一个提交（PR #1 因此显示为已合并）。`windows-ci` 在 GitHub 上真实运行过两次（一次在 PR 上，一次在推送到 `main` 时），都通过，包括在托管 runner 上跑全部测试、构建安装包、两项核对和打包版自检（`evidence/release/ci-and-main.txt`）；runner 上构建的那一份安装包没有人测过，也不在草稿里。草稿工作流没有在 GitHub 上运行过，只在本地按全新签出模拟过（打包版自检有一处偶发失败没有修，见 `WINDOWS-PACKAGING.md` 第 5 节）。公开发布被两件事卡着：许可证与第三方资产的权益还没有决定，Windows 10 上还没有做过实机测试。

## 复现

```bash
npm ci
npm test
npm run package:win
npm run verify:package
npm run install:electron
npm run verify:runtime
```

实机测试用的脚本在仓库根目录的 `release/qa/`：`inspect.ps1`（只读地查看安装、注册表、进程、窗口、令牌、网络端点）、`run-restricted.ps1`（用受限令牌启动，证明不需要管理员权限）、`drive.cjs`（经调试端口与运行中的应用对话）、`wizard.ps1`（列出、截取并操作安装器窗口）、`observe-network.ps1`（网络观察）、`run-packaged.ps1`（启动安装版并记录退出码）。
