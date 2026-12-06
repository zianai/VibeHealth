---
action_id: "A-002"
target: "github.com:zianai/VibeHealth, tag refs/tags/v0.1.0"
environment: "public GitHub repository zianai/VibeHealth (production GitHub)"
payload_scope: "one annotated tag (object 6fcbe4c9ea85f97f267546f4a21f5891bf36ec48) pointing at 52aa44b9815c839c93db424dd15f3ac9f78c04d2; no force"
subject: "git:52aa44b9815c839c93db424dd15f3ac9f78c04d2"
subject_paths:
  - ".github/workflows/draft-release.yml"
  - ".github/workflows/windows-ci.yml"
  - "docs/vibehealth/release/RELEASE-NOTES-v0.1.0.md"
  - "package.json"
authorization_basis: "direct-human-instruction"
authority_ref: "work/active/T-015-mvp-release-windows/task.yaml"
one_shot: true
idempotency_key: "refs/tags/v0.1.0@6fcbe4c9ea85f97f267546f4a21f5891bf36ec48"
expires_at: "2026-12-07T00:00:00Z"
timeout_seconds: 600
status: succeeded
observation: "git ls-remote: refs/tags/v0.1.0 = 6fcbe4c9ea85f97f267546f4a21f5891bf36ec48, peeled = 52aa44b9815c839c93db424dd15f3ac9f78c04d2"
reconciliation_result: "remote tag and its peeled commit read back with git ls-remote after the push"
reconciliation_ref: "docs/vibehealth/release/evidence/release/draft-release-commands.txt"
compensation: "git push origin --delete v0.1.0 (the draft release would then fail --verify-tag on publish; delete the draft first)"
retry_allowed: false
---

# A-002 — 推送标签 `v0.1.0`

执行者：T-015 的代理，2026-12-06（UTC 10:33 之前），在 A-001 成功之后。授权依据同 A-001（人的直接指示「我已完成登录，剩下的你帮我完成」，`subject_paths` 同 A-001）。

命令：`git push origin v0.1.0`，远端回 `* [new tag] v0.1.0 -> v0.1.0`。一次成功，没有失败过的尝试。

标签是带说明的（annotated），在本地创建时指向 `52aa44b`，与 `release/v0.1.0` 是同一个提交。读回的远端状态：

```
6fcbe4c9ea85f97f267546f4a21f5891bf36ec48	refs/tags/v0.1.0
52aa44b9815c839c93db424dd15f3ac9f78c04d2	refs/tags/v0.1.0^{}
```

网络路径同 A-001（走系统代理 `127.0.0.1:10808`）。
