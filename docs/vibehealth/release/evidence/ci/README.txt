T-015：两个 GitHub 工作流的本地模拟（2026-12-06）

这两个工作流没有在 GitHub 上实际运行过。这里是在本机做的替代验证，不是 GitHub runner 上的结果。
证据按实际发生的样子保留：其中一次的打包版自检失败了，没有被后来的通过覆盖。

做法
  用临时索引（GIT_INDEX_FILE）把当时的工作区（git add -A，578 个文件）导出成两份完整副本，放在仓库之外的临时目录：
    A. core.autocrlf=false —— 按提交时的原样签出。这是工作流第一步（git config --global core.autocrlf false）之后的做法。
    B. core.autocrlf=true  —— 按 CRLF 签出。这是 GitHub 的 Windows runner 上 Git 的默认做法。
  真实的索引没有被碰（导出前后暂存区都是空的），没有产生提交对象，HEAD 没有变。副本在跑完后删除。
  驱动脚本只在本机：.baseline/mvp-release-2026-12-05/tools/ci-sim.sh。
  同一份最终工作区完整模拟了两次（下面叫第 3 次、第 4 次；更早的两次是在工作流修正之前跑的，没有归档）。

A. 按提交时的原样签出 —— 与工作流的步骤顺序相同
  第 3 次
    00-summary.txt                          每一步的退出码
    a1-npm-ci.txt                           npm ci                          退出码 0
    a2-npm-test.txt                         npm test                        退出码 0；351 条，351 通过，0 失败
    a3-install-electron.txt                 npm run install:electron       退出码 0
    a4-package-win.txt                      npm run package:win             退出码 0
    a5-verify-package.txt                   npm run verify:package          package verified
    a6-verify-runtime.txt                   npm run verify:runtime          runtime verified
    a7-packaged-selftest-launch-run3-failed.json    对构建出的 VibeHealth.exe 跑 --selftest    程序退出码 1，9.4 秒
    a8-packaged-selftest-result-run3-failed.json    自检写出的结果                  ok: false，只记到第 13 条
    a9-installer.sha256                     这份副本构建出的安装包：112,529,086 字节，sha256
                                            384afc9b0e19f8f28f85d9b93f512dc85fc0658e7ad4fd51d3476fe549cadac9
  第 4 次
    00-summary-run4.txt                     每一步的退出码（全部为 0）
    a2b-npm-test-run4.txt                   npm test                        退出码 0；351 条，351 通过，0 失败
    a7b-packaged-selftest-launch-run4.json  打包版 --selftest                退出码 0，22.7 秒
    a8b-packaged-selftest-result-run4.json  自检写出的结果                  ok: true，54 条
    a9b-installer-run4.sha256               安装包：112,529,081 字节，sha256
                                            e6304e6e97c999f1c9b89066fb7fe8ee81b48026b21b56d1478640379a30d0c8

  这两个安装包与 WINDOWS-QA.md 测的那一份（793cc3b3…）都不是同一个文件：安装包不可复现。

第 3 次的打包版自检为什么失败
  失败点是「panel eye row: —」：自检打开快速面板后读了状态行，护眼那一格还是页面初始的占位符「—」，
  期望的是「20 分钟后」。面板的状态行是页面加载后异步向主进程取的。失败那次退出时存下的状态里，
  护眼剩余时间是 1,200,000 毫秒（20 分钟），不是过期，也不是安静模式；主进程日志里没有任何 IPC 报错。
  所以最可能的解释是时序：自检读到的那一刻，面板还没拿到第一次状态。
  同一份运行时代码的打包版自检，收尾期间一共跑了 18 次（不含更早做实机测试时的几次，那几次都通过了）：
    - 刚构建出来、第一次运行的副本：4 次，3 次通过，1 次失败（就是第 3 次）。
    - 已经在磁盘上放了一阵的第 6 次构建：14 次，全部通过（8 次空载，6 次在 8 个忙循环压着 16 个逻辑处理器的负载下），
      见 selftest-reruns.tsv。
  原因没有被稳定复现，也就没有被证实。自检脚本里「打开面板后固定等 500 毫秒再读」是 T-012 的断言逻辑，
  本任务没有改它（T-015 决策 22）。

B. 按 CRLF 签出 —— 预期失败，用来留住证据（第 3 次）
  b1-npm-ci.txt                           npm ci                          退出码 0
  b2-npm-test.txt                         npm test                        退出码 1：266 条里 1 条失败，后面的两套测试因此没有跑。
                                          失败的是「the policy seed and the scenario fixtures are byte-identical to the
                                          delivery package」（test/companion/policy-templates.test.cjs）。

工作流里的 PowerShell 片段（没有单独的文件，结果记在这里）
  本机只有 Windows PowerShell 5.1，runner 上是 pwsh 7。
  - 两个工作流里全部 18 个 PowerShell 步骤，用 PowerShell 自带的语法解析器逐个解析：0 个错误。
  - 「Generate SHA256」那一步原样执行：写出 97 字节，ASCII，无 BOM，以 LF 结尾；
    sha256sum -c 结果为 OK，与 Get-FileHash 的结果一致。
    修正之前它写出的是 CRLF，sha256sum -c 会把 \r 当成文件名的一部分而失败（T-015 决策 21）。
  - 「Verify tag and package version」那一步在一个临时克隆里执行了五遍：
    tag 存在且指向所签出的提交时退出码 0；tag 与 package.json 的版本不符、tag 格式不对、tag 不存在、
    tag 指向别的提交这四种情况都以对应的提示中止，退出码 1。克隆已删除，真实仓库没有变化。
  - 「Create GitHub draft pre-release」没有执行：它需要 GitHub 令牌。

没有验证的东西
  GitHub 托管 runner 的环境、三个 Action 自身的运行、用 GITHUB_TOKEN 建草稿这一步。三个 Action 的提交哈希逐个与 GitHub 上
  tag 指向的提交核对过，但 Action 没有在这里执行。构建时在命令行设了 ELECTRON_MIRROR 与 ELECTRON_BUILDER_BINARIES_MIRROR
  （本机直连 GitHub 超时），runner 上不需要。

证据里的本机账户目录名已换成 <user>，计算机名已换成 <machine>，其余内容原样保留。
