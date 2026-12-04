# VibeHealth · 证据核查记录（EVIDENCE-AUDIT）

| 项 | 内容 |
|---|---|
| 版本 | 1（2026-12-04） |
| 对象 | `src/health/data/evidence.json`：10 条证据记录，与交付包 `02-EVIDENCE-REGISTRY.json` 逐字节相同（sha256 `4eb02575…323cac`） |
| 结论 | **10 条全部是 `clinical_review_status: pending`。没有任何一条经过独立医学审核。** 引擎的发布门禁因此保持关闭 |
| 三种「核查」要分清 | 见下表 |

## 1. 三种核查，不是一回事

| 说法 | 谁做的 | 意思 | 不代表什么 |
|---|---|---|---|
| `source_checked`（2026-12-04） | 交付包的作者（一个 agent） | 当天看过所指的机构网页、指南页面或论文摘要，记下它支持的断言、适用人群与限制 | 不代表医学审核；不代表看过论文全文（5 条只有摘要） |
| 本次 HTTP 复查（2026-12-04） | 本专项的执行者（agent），从开发机所在网络 | 只是可达性与关键措辞的机械核对 | 不代表读懂或评价了研究；不是审核 |
| 独立医学审核 | **尚未发生** | 由具备资质、与本项目无利益关系的审核人逐条核对并签署 | — |

## 2. 逐条记录

| ID | 来源 | 交付包记录的核查范围 | 本次 HTTP 复查结果 | 临床审核 |
|---|---|---|---|---|
| E01 | American Academy of Ophthalmology，*Eye Strain and Sleepy Eyes* | 索引页面文本 | **可达**。原文：「Every 20 minutes, shift your eyes to look at an object at least 20 feet away, for at least 20 seconds.」与登记的断言一致 | pending |
| E02 | American Optometric Association，*Computer vision syndrome* | 索引页面文本 | **无法核实**：HTTP 403（站点拦截自动访问） | pending |
| E03 | *Optometry and Vision Science*，*20-20-20 Rule: Are These Numbers Justified?*（PubMed 36473088） | 摘要 | **无法核实**：PubMed 返回要求 cookie 的拦截页，没有取到摘要 | pending |
| E04 | *Contact Lens and Anterior Eye*，*Testing the 20-20-20 rule*（PubMed 35963776） | 摘要 | **无法核实**：同上 | pending |
| E05 | WHO，*Guidelines on physical activity and sedentary behaviour*（NCBI Bookshelf NBK566046） | 在线推荐条文 | **可达**。页面标题相符；可见「Strong recommendation, moderate certainty」字样 | pending |
| E06 | *Medicine & Science in Sports & Exercise*，*Breaking Up Prolonged Sitting…*（PubMed 36728338） | 摘要 | **无法核实**：同上 | pending |
| E07 | UK Health and Safety Executive，*Working safely with display screen equipment* | 网页文本 | **可达**。原文：「Take short breaks often, rather than longer ones less often. For example 5 to 10 minutes every hour is better than 20 minutes every 2 hours. Ideally, users should be able to choose when to take breaks.」与登记的断言一致 | pending |
| E08 | 中国营养学会，《中国居民膳食指南 2022》准则六 | 索引页面文本 | **无法核实**：TLS 证书校验失败（证书与主机名不符），没有绕过 | pending |
| E09 | CDC，*About Sleep* | 网页文本 | **无法核实**：HTTP 403 | pending |
| E10 | National Kidney Foundation，*Nutrition and Home Dialysis* | 索引页面文本 | **可达**（下载超时，取到约 212 KB）。可见「Limit the amount of fluid in your body … Too much fluid in your body can cause:」 | pending |

合计：4 条可达且关键措辞与登记相符，6 条本次无法核实。复查方法是对每个地址发一次普通的 HTTPS 请求（20 秒超时、通用客户端标识），在取回的页面里查找关键措辞；没有绕过任何访问限制。

## 3. 结构完整性

`npm run test:health` 里的 `registry.test.cjs` 断言：10 条记录 ID 唯一、版本是语义化版本、`source_url` 是 https、`supports_claim`、`population`、`limitations`、`access_scope`、`source_checked_at` 齐全；`certainty_if_reported` 只在原文自己给出时才填（10 条里只有 E05 填了，并注明是照引推荐意见）。这些是**字段齐不齐**的检查，不是内容真假的检查。

## 4. 引擎如何对待这些证据

- 规则可以引用 `pending` 的证据，在原型模式下用合成数据跑测试。
- `release` 模式下，只要证据还是 `pending`，规则就不可能获准输出医学数值：规则若自称 `approved` 而证据未批准，会被自动降回 `pending`（`RULE_STATUS_DE_ESCALATED`）。
- 证据被标成 `rejected` 时，引用它的规则整体拒载。
- 未经批准时，`explain` 输出里证据的 `supports_claim` 与 `limitations` 是 `null`——医学断言原文不外发。

## 5. 审核清单的格式（给将来的审核流程）

```json
{
  "manifest_version": 1,
  "registry_version": "1.0.0-draft",
  "ruleset_version": "1.0.0-draft",
  "issuer": { "name": "…", "role": "…", "organization": "…" },
  "approvals": [{
    "rule_id": "R01.EYE_LOOK_AWAY",
    "rule_version": "1.0.0-draft",
    "evidence": [{ "id": "E01", "version": "1.0.0" }, { "id": "E02", "version": "1.0.0" }],
    "content_sha256": "<approvalContentHash(rule, evidenceRecords)>",
    "reviewer": { "name": "…", "role": "physician | clinical_reviewer | medical_reviewer", "organization": "…" },
    "reviewed_at": "YYYY-MM-DD",
    "approved_claims": ["…"],
    "limitations": ["…"]
  }]
}
```

要放行，还必须同时满足：规则集的 `clinical_release_approved` 为 `true`；规则与其全部证据的 `clinical_review_status` 为 `approved` 且证据带 `reviewed_at`。规则或证据改动一字，`content_sha256` 就不再匹配。

**局限（必须说清楚）**：引擎能校验的是「清单签发之后内容没有被改过」和「审核人角色字段合规」。它无法证明清单真的出自一位医学审核人——没有签名密钥，也没有指定的持钥人。工程人员或 agent 可以编出一份格式正确的清单，所以清单的真实性只能由仓库的评审流程来保证；签署方式要在 Phase 06 之前定下来。在那之前，`release` 模式的医学数值输出应当被视为**不可用**。

## 6. 待办

1. 指定独立医学审核人（Phase 01 DECISIONS 的 PD-15）。
2. 取得 E03、E04、E06 三篇论文的全文或可靠摘要，以及 E02、E08、E09 三个页面的可访问版本，由审核人核对。
3. 审核人逐条填写 §5 的清单；工程侧不改任何 `pending`。
