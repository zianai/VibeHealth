# Coding Agent Prompt — VibeHealth MVP 0.1.0 Windows Public Release

正式启动 **VibeHealth MVP 0.1.0 — Windows Public Release Engineering**。

产品负责人已经确认：
- 平台：Windows 10 / Windows 11
- 架构：首发 x64
- 分发：GitHub 公开 Release
- 版本目标：0.1.0 Beta
- 目标：尽快交付可安装、可日常使用的桌面应用，不等待完整 AI Agent 路线。

请完整阅读本任务包全部文档与 workflow 模板。**以当前本地工作区为真实基线，不以公开 GitHub main 覆盖本地进度。**

## A. 开工审计
1. 检查 Git branch / HEAD / `git status --short` / 所有 active tasks。
2. 保护其他 Coding Agent 的未提交修改；不 reset、clean、stash、覆盖或擅自切换分支。
3. 读取 `AGENTS.md`、`project/state.yaml`、最新 Phase 05B 记录、`package.json`、`package-lock.json`、`electron/main.cjs`、所有 preload、窗口页面、资产路径和迁移逻辑。
4. 逐项确认 Phase 05B UI 是否真实接入运行时；未接入的模块不得伪称已完成。
5. 输出实际运行文件/资源清单，确认打包时必须包含哪些文件。

## B. 关键安全更新
1. 公开仓库观察到 Electron 37.10.3；该版本已 EOL。
2. 在执行时核对 Electron 官方发布页，选择当前受支持稳定分支的最新 patch。2026-12-05 观察到的最新稳定版为 Electron 45.6.1。
3. 先审查 Electron 45 breaking changes，特别是 sandboxed preload 行为变化；升级后修复并运行所有回归测试。
4. 维持 contextIsolation、nodeIntegration=false、sandbox 和严格 IPC 校验。
5. 不要以 `--no-sandbox` 作为发布修复。
6. 运行 `npm audit`，不得盲目 `npm audit fix --force`。

## C. Windows packaging
1. 使用 electron-builder v26 stable（2026-12-05 观察到 v26.18.1；执行时重新核对）作为最小侵入打包工具。
2. 新增 `package:win`，目标 `nsis` + `x64`，`--publish never`。
3. 默认 per-user 安装，不强制管理员权限。
4. 固定 appId、productName、exe 名称和 Windows icon；appId 一经发布不可随意更改。
5. 主产物 `VibeHealth-Setup-0.1.0-x64.exe`。
6. 确认 asar、资源路径、pose sheets、字体、字体许可和本地页面在 packaged app 内正常。
7. 不增加 portable / MSI / MSIX / auto-update。

## D. Existing user data
1. 验证旧 `护眼精灵` state.json 迁移到 VibeHealth userData。
2. 原始数据必须先备份，迁移不能只移动唯一副本。
3. 安装/升级不能重置 reminder settings、quiet/hidden 语义、窗口位置。
4. 卸载默认保留用户数据；实测卸载重装后设置行为。
5. 不在未备份情况下改动现有真实用户目录。

## E. GitHub Actions
1. 加 Windows CI workflow：PR/push main → `npm ci` → `npm test` → `npm run package:win` → 上传 installer artifact。
2. 加手动 `workflow_dispatch` release workflow，输入已存在的 tag。
3. 校验 tag 与 package.json version 一致。
4. 在 Windows runner 构建并计算 SHA256。
5. 使用最小权限 `GITHUB_TOKEN` (`contents: write`) 创建 GitHub draft pre-release。
6. 不自动 publish；不在 PR workflow 发布；不需要 PAT。
7. 不提交签名证书或任何 secret。

## F. Real Windows QA
按 `docs/05-WINDOWS-QA.md` 实测 Windows 10 22H2 和 Windows 11 x64：
- clean install / launch / tray / pet / panel / reminder / settings；
- quiet/hide / quit / restart / open-at-login（如保留）；
- old state migration / upgrade / uninstall / reinstall；
- 100/125/150/200% DPI / multi-monitor / mouse passthrough；
- lock / sleep / wake；
- installer hash。

所有项目记录 PASS / FAIL / BLOCKED / NOT_RUN。不能用 CI 构建成功替代真实 Windows QA。

## G. License and public release
1. 检查 GitHub 仓库 license metadata 和所有第三方资产。
2. 不擅自替产品负责人选择 MIT 或其他 license。若无 license 决策，建立 `LICENSE-DECISION.md` 并将最终公开发布标为 BLOCKED；可以完成构建和 draft。
3. 保留 LXGW WenKai OFL notice；创建/更新 THIRD-PARTY-NOTICES。
4. 准备 privacy notice 和 release notes；只写已验证事实。
5. 如果未签名，明确说明 SmartScreen 可能显示未知发布者警告，不教用户关闭安全防护。

## H. Scope lock
不开发：
- full Companion Agent / LLM；
- long-term memory；
- real Coding Agent integrations；
- cloud / telemetry / account / sync；
- camera / gaze / wearable;
- auto-updater;
- macOS / Linux / ARM64;
- health score / streak / leaderboard.

保留现有 Legacy Scheduler 作为 0.1 runtime，除非本地代码审计证明存在阻塞发布的缺陷。Health / Context 独立引擎继续保留测试，但不得在没有安全联调和医学审核的情况下冒充生产能力。

## I. Final output
- local HEAD / branch / dirty state；
- Electron version and support status；
- package tool version；
- exact installer path / size / SHA256；
- test raw summary；
- Windows QA matrix；
- app ID / installer settings；
- legacy data migration result；
- license and third-party asset decision；
- signing status / SmartScreen notice；
- draft GitHub Release URL；
- unresolved blockers；
- final GO / NO-GO recommendation.

本轮可以连续实施开发，但不得擅自发布正式 Release、选择许可证、购买签名证书或破坏性修改用户数据。
