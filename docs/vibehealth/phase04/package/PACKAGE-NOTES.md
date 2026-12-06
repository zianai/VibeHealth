# 交付包原样副本（说明）

`VibeHealth-Phase04-Companion-Agent.zip`（sha256 `10942ef7be2f41435d5b1224276305650be4937b5139bdd2813e3f247965aa55`）里的 8 个文件，逐字节复制到本目录，没有改动。留在仓库里只是为了让下一位执行者读得到要求；**它不是新的权威来源**——要求和指令的权威仍来自下达指令的人（PC-13，见 `docs/vibehealth/phase01/DECISIONS.md` §1）。

本文件不是交付包的一部分。包内自带的索引是 [`README.md`](README.md)，它在包里就叫这个名字。

交付包自己在 `README.md` 里说明：它是在「未读取最新 GitHub 工作树」的前提下写的。它与仓库真实接口的出入记在 [../ADR-INTERFACE-DIFFERENCES.md](../ADR-INTERFACE-DIFFERENCES.md)。

| 文件 | sha256 | 落到哪里 |
|---|---|---|
| `01-AGENT-SPEC.md` | `805341f53efad4e6f1f76af6b7859d8e113c046e69b6ce27e5e6ded23d997604` | 设计依据 → [../AGENT-SPEC.md](../AGENT-SPEC.md) |
| `02-INTERFACE-CONTRACT.md` | `427c0a5da5f74246f6cd6b09d25994f66ab13b91271495dd9bd534a9eed2dd8e` | 接口契约 → [../ADR-INTERFACE-DIFFERENCES.md](../ADR-INTERFACE-DIFFERENCES.md) |
| `03-SCHEDULER-POLICY.json` | `6d78c0644819393e71c32e1ed1ad56a0efdd911155842ad5bf7b91457bba1d0d` | `src/companion/data/scheduler-policy.json`（字节一致，测试钉住哈希） |
| `04-COMPANION-VOICE-AND-MODEL.md` | `6112e529dfdcdebbd46d533d16ab9d72d15858397326e7c01bc67725b13d24e3` | `src/companion/data/templates.json`（14 条原文 + 禁用词表） |
| `05-SCENARIO-FIXTURES.json` | `56abe06fd95259732b79a4dec284dd5479e6fdec7a1d310daee2f97d29ca2534` | `test/companion/fixtures/scenarios.json`（字节一致，测试钉住哈希） |
| `06-ACCEPTANCE.md` | `4544f61e004bbe6f659bc4a9f8f87fe454c904676f0aefeca9da53adbf1871d1` | CA01–CA44 / G41–G47 → [../ACCEPTANCE.md](../ACCEPTANCE.md) |
| `07-CODEX-PROMPT.md` | `19f736460233e85b302ee6f7245f2944f58720f4bf630c2927fa4f09406dd07d` | 执行指令 |
| `README.md` | `3ac4024a746b4b689a88ff70e6118486e69665936ecb07cd472329e2402afacc` | 包内索引（交付包自带） |

哈希对应 LF 字节；工作树里的行尾由 `core.autocrlf=true` 归一。夹具文件里每个场景的 `status` 仍是交付包写的 `NOT_RUN`——那是设计向量的原始状态，没有改；实测状态在 [../ACCEPTANCE.md](../ACCEPTANCE.md)。
