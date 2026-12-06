---
action_id: "A-003"
target: "github.com:zianai/VibeHealth, release for tag v0.1.0"
environment: "public GitHub repository zianai/VibeHealth (production GitHub); release is a draft, visible only to the repository owner"
payload_scope: "one draft pre-release titled 'VibeHealth 0.1.0 — Windows Beta' with three assets: VibeHealth-Setup-0.1.0-x64.exe (112510021 bytes), SHA256SUMS.txt (97 bytes), RELEASE-NOTES-v0.1.0.md (4585 bytes); body = RELEASE-NOTES-v0.1.0.md; not published"
subject: "provider:github.com/zianai/VibeHealth/releases/471102233"
authorization_basis: "direct-human-instruction"
authority_ref: "work/active/T-015-mvp-release-windows/task.yaml"
one_shot: true
idempotency_key: "release-draft-v0.1.0-id-471102233"
expires_at: "2026-12-07T00:00:00Z"
timeout_seconds: 600
status: succeeded
observation: "GitHub API: release id 471102233, draft=true, prerelease=true, tag_name=v0.1.0, published_at=null, three assets state=uploaded with sha256 digests equal to the local files; unauthenticated release list is empty"
reconciliation_result: "release and asset digests read back from the GitHub API and compared with sha256sum of the local files; all three equal"
reconciliation_ref: "docs/vibehealth/release/evidence/release/draft-release-api.json"
compensation: "gh release delete v0.1.0 --yes (deletes the draft; the tag stays)"
retry_allowed: false
---

# A-003 — 创建 Draft Pre-release `v0.1.0`

执行者：T-015 的代理，2026-12-06。Release 的 `created_at` 是 `2026-12-06T10:33:04Z`，三个附件上传完成于 `10:46:28Z`。

授权依据同 A-001（人的直接指示「我已完成登录，剩下的你帮我完成」：建草稿预发布、上传安装包、SHA256SUMS 与 Release Notes、核对附件；不发布）。主体是 GitHub 上这个 Release 的编号 `471102233`；三个附件的 SHA256 见下表，安装包那一份是 `sha256:793cc3b3780b7bf407e70c10c38640abc908f2d65ae2a28edd1cebe2c092dee2`。

## 怎么建的

没有用草稿工作流（它的文件不在默认分支上，触发不了，见交接）。直接执行：

```
gh release create v0.1.0 dist/VibeHealth-Setup-0.1.0-x64.exe dist/SHA256SUMS.txt docs/vibehealth/release/RELEASE-NOTES-v0.1.0.md \
  --repo zianai/VibeHealth --draft --prerelease --verify-tag \
  --title "VibeHealth 0.1.0 — Windows Beta" --notes-file docs/vibehealth/release/RELEASE-NOTES-v0.1.0.md
```

一次成功。上传的是本机实测过的那一份安装包（`WINDOWS-QA.md` 的结论只属于它），不是工作流构建的。

## 读回的状态

| 项 | 值 |
|---|---|
| Release id | `471102233` |
| `draft` / `prerelease` | `true` / `true` |
| `tag_name` | `v0.1.0` |
| `published_at` | `null` |
| `target_commitish` | `main`（只是默认分支的标签；实际绑定的是已存在的标签 `v0.1.0` → `52aa44b`） |
| 作者 | `zianai` |

| 附件 | 字节 | GitHub 读回的 SHA256 | 与本地 |
|---|---|---|---|
| `VibeHealth-Setup-0.1.0-x64.exe` | 112,510,021 | `793cc3b3780b7bf407e70c10c38640abc908f2d65ae2a28edd1cebe2c092dee2` | 相同 |
| `SHA256SUMS.txt` | 97 | `3892f4048c3a289ae85f3ae33e9322da320db45b2d4202ea41cae44c9aeae8e1` | 相同 |
| `RELEASE-NOTES-v0.1.0.md` | 4,585 | `2f90cdfd4502a4b2787082608b7f967fc68620e38097afe3da4a886a7d6e0514` | 相同 |

未登录访问 `https://api.github.com/repos/zianai/VibeHealth/releases` 返回空列表，说明草稿对外不可见。

## 没有做的

没有点「Publish」，也没有改 Release 的可见性。正式发布要等产品负责人确认许可证、第三方资产权益、签名状态和实机测试结果。

## 网络路径

同 A-001（走系统代理 `127.0.0.1:10808`）。
