---
action_id: "A-001"
target: "github.com:zianai/VibeHealth, branch refs/heads/release/v0.1.0"
environment: "public GitHub repository zianai/VibeHealth (production GitHub)"
payload_scope: "one new branch pointing at 52aa44b9815c839c93db424dd15f3ac9f78c04d2 (parent 51e3d35); no force, no other ref"
subject: "git:52aa44b9815c839c93db424dd15f3ac9f78c04d2"
subject_paths:
  - ".github/workflows/draft-release.yml"
  - ".github/workflows/windows-ci.yml"
  - "docs/vibehealth/release/RELEASE-NOTES-v0.1.0.md"
  - "package.json"
authorization_basis: "direct-human-instruction"
authority_ref: "work/active/T-015-mvp-release-windows/task.yaml"
one_shot: true
idempotency_key: "refs/heads/release/v0.1.0@52aa44b9815c839c93db424dd15f3ac9f78c04d2"
expires_at: "2026-12-07T00:00:00Z"
timeout_seconds: 600
status: succeeded
observation: "git ls-remote: refs/heads/release/v0.1.0 = 52aa44b9815c839c93db424dd15f3ac9f78c04d2; refs/heads/main unchanged at 51e3d35afd413d9fc8e2048f8820041d7bd6f66b"
reconciliation_result: "remote state read back with git ls-remote after the push (docs/vibehealth/release/evidence/release/draft-release-commands.txt)"
reconciliation_ref: "docs/vibehealth/release/evidence/release/draft-release-commands.txt"
compensation: "git push origin --delete release/v0.1.0 (branch only; would not undo the tag or the draft release)"
retry_allowed: false
---

# A-001 — 推送分支 `release/v0.1.0`

执行者：T-015 的代理，2026-12-06（UTC 10:33 之前）。

## 授权依据

人在对话里的直接指示，2026-12-06：「我已完成登录，剩下的你帮我完成」。它指向此前给产品负责人看过的第一种做法：提交到独立分支 `release/v0.1.0`、打标签 `v0.1.0`、推送分支与标签、建草稿预发布并上传安装包、SHA256SUMS 与 Release Notes、核对附件、回填记录；不更新 `main`，不正式发布。原文记在 `task.yaml` 的说明里。

`subject_paths` 列的是这次推送带上去、能界定这个提交的四份文件（推送的实际上是整棵工作区的快照，472 个文件）。

## 经过

1. **第一次尝试被远端拒绝，没有生效。** GitHub 返回 `refusing to allow an OAuth App to create or update workflow .github/workflows/draft-release.yml without workflow scope`。原因是 `gh` 登录令牌只有 `repo` 权限。随后用 `git ls-remote` 确认远端没有这个分支和标签，属于明确的「没有执行」。
2. **补权限。** `gh auth refresh -h github.com -s workflow`，由人在浏览器里输入一次性代码完成授权；令牌权限变为 `gist, read:org, repo, workflow`。
3. **第二次尝试成功。** `git push -u origin release/v0.1.0`，远端回 `* [new branch]`。

## 读回的远端状态

```
51e3d35afd413d9fc8e2048f8820041d7bd6f66b	refs/heads/main
52aa44b9815c839c93db424dd15f3ac9f78c04d2	refs/heads/release/v0.1.0
```

## 这次推送公开了什么

`52aa44b` 是整棵工作区的快照，共 472 个文件（456 个新增、16 个改动），其中包含其他任务（T-009 到 T-014）此前未提交的成果，以及权益还没有记录的角色立绘与图标（`LICENSE-DECISION.md`、`THIRD-PARTY-NOTICES.md`）。仓库是公开的，所以这些内容从推送起就对外可见。交接里此前写过这一点，人在知情后仍指示推送。

## 网络路径

这台机器直连 `github.com` 超时（`api.github.com` 可以直连）。推送和后面所有 GitHub 命令都走 Windows 系统代理 `127.0.0.1:10808`（`HKCU\...\Internet Settings` 里 `ProxyEnable=1`、`ProxyServer=127.0.0.1:10808`），只在单条命令里用 `-c http.proxy` / 环境变量指定，没有改 Git 或系统的配置。
