---
task_ref: "work/active/T-015-mvp-release-windows/task.yaml"
subject: "git:52aa44b9815c839c93db424dd15f3ac9f78c04d2"
subject_ref: "docs/vibehealth/release/evidence/release/draft-release-api.json"
subject_paths:
  - ".github/workflows/draft-release.yml"
  - ".github/workflows/windows-ci.yml"
  - "docs/vibehealth/release/RELEASE-NOTES-v0.1.0.md"
  - "package.json"
mode: "independent_actor"
actor_modified_subject: false
verdict: "passed"
action_refs:
  - work/active/T-015-mvp-release-windows/actions/A-001-push-branch.md
  - work/active/T-015-mvp-release-windows/actions/A-002-push-tag.md
  - work/active/T-015-mvp-release-windows/actions/A-003-draft-release.md
x_later_actions_not_covered:
  - work/active/T-015-mvp-release-windows/actions/A-004-fast-forward-main.md
---

# Review

对象是 2026-12-06 的三个对外动作：把提交 `52aa44b` 推到 `origin/release/v0.1.0`（A-001）、推送标签 `v0.1.0`（A-002）、建草稿预发布并上传三个附件（A-003）。A-003 的附件主体是 `sha256:793cc3b3780b7bf407e70c10c38640abc908f2d65ae2a28edd1cebe2c092dee2`。

- Evidence inspected: 复核者自己运行 `git ls-remote origin`、`git rev-parse`、`git status -uall`、`sha256sum`、`git show v0.1.0:<路径> | sha256sum`、`gh api repos/zianai/VibeHealth/releases`、未登录的 `curl https://api.github.com/repos/zianai/VibeHealth/releases`、`gh run list`，读了三份动作记录、`task.yaml`、`WINDOWS-QA.md` 第 3 节、`evidence/release/` 下两个文件和已上传的 Release Notes 全文。本仓库里的读回结果在 `docs/vibehealth/release/evidence/release/`。
- Findings:
  - 远端：`refs/heads/release/v0.1.0` = `52aa44b…`；`refs/tags/v0.1.0` = `6fcbe4c…`，剥壳后 = `52aa44b…`；`refs/heads/main` = `51e3d35…`，没有变。
  - Release：恰好一个，id `471102233`，`draft: true`、`prerelease: true`、`published_at: null`、`tag_name: v0.1.0`、作者 `zianai`；恰好三个附件，都是 `uploaded`，名字、字节数、SHA256 与 A-003 的表逐项相同，也与本地三个文件的 `sha256sum` 相同。上传的 Release Notes 与标签 `v0.1.0` 里的那一份字节相同；Release 正文与该文件相同。
  - 未登录访问 Release 列表返回空数组；`gh run list` 为空（这次推送没有触发任何工作流运行）。
  - 工作区里未提交的回填只有 6 个被改的记录与文档、5 个新增文件（`evidence/release/` 两个、`actions/` 三个），没有任何源码文件被改。
  - 记录里没有一处把草稿写成「已发布」。
  - **发现一处数字出入（已由协调者在复核之后改正，不在本复核的对象 `52aa44b` 里）**：`WINDOWS-QA.md` 的统计行写成 PASS 20 / PASS＊ 12 / NOT_RUN 10，复核者逐行数表是 PASS 21 / PASS＊ 11 / NOT_RUN 10——WIN41 从带保留改为通过时，协调者只加了通过、没有减保留；结论行与 `task.yaml` 的说明里「12 项有保留」应为 11。方向是多报了保留项。协调者改成了 21 / 11 / 10 与「11 项有保留」，这一处改正没有再经复核者看过。
- Limitations: 没有把 GitHub 上的安装包下载回来逐字节比对，只比对了 API 报告的 `digest` 与本地哈希。只核对了终态，没有核对过程（第一次推送被拒、`workflow` 权限的授权、推送的具体时刻）。`gh` 令牌的实际权限、Windows 实机证据的内容、其余发布文档的正文没有重看。回填的记录在复核时还没有提交，远端 `release/v0.1.0` 上的 `WINDOWS-QA.md` 还是回填前的版本。
- Actor relationship: 复核者是一个独立的子代理，没有参与推送、建草稿和写记录，拿到的只有要核对的声明和只读的限制；它不能改文件，也没有改。协调者（执行动作的代理）根据它的报告改了上面那处数字。
- Verdict reason: 三个动作记录声称的终态——远端的分支、标签、`main` 的位置，草稿的状态与三个附件的校验和，草稿对外不可见——都被复核者独立读到的事实证实；没有发现夸大或与事实相反的陈述，唯一的出入是一处对己不利的计数错误，已改正。
- 复核之后发生的（不在本复核范围内）：同日更晚，`main` 被快进到 `b34c33b`（A-004），上面「`main` 没有变」说的只是复核那一刻；A-004 没有独立复核。
