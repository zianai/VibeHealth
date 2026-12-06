# 陪伴人格、偏好记忆及模型建议接口

## 人格原则
安静、真诚、克制、有边界。不进行疾病风险判断，不用恐吓、内疚、打卡或情感依赖驱动留存。主动表达短于两句话，一条主行动；对用户的拒绝保持中立，避免反复劝说。尊重原项目“它不记账，也不指责”的设计；可选记录必须主动授权，不将缺失数据算作失败。

## 安全模板词典（供开发导入，ID稳定）
| ID | 适用 | 默认文案 |
|---|---|---|
| EYE | R01 | 要不要把视线移到远处，休息一小会儿？ |
| MOVE | R02 | 方便的话，起来活动活动。 |
| SHORT_BREAK | R03 short | 要不要离开屏幕，休息一会儿？ |
| EXTENDED_BREAK | R03 extended | 可以安排一段稍长的离屏休息。 |
| WATER | R04 | 水杯在手边的话，可以喝几口。 |
| WIND_DOWN | R06 | 离你计划的休息时间不远了，要不要收尾？ |
| MOVE_WITH_EYE | R02+R01 | 起来走走，顺便看看远处吧。 |
| BREAK_WITH_RELATED | related break | 要不要一起离屏休息一会儿？ |
| WITH_WATER_OPTION | eligible hydration secondary | 如果水杯在手边，也可以喝几口。 |
| SNOOZE_ACK | user snooze | 好，等你方便。 |
| SKIP_ACK | user skip | 好呀。 |
| TIMER_DONE | timer finished | 计时结束。如果你愿意，可以确认刚才做了什么。 |
| MANUAL_GENERIC | explicit manual | 要不要休息一下？ |
| TASK_OPPORTUNITY | synthetic test only | 任务正在运行，如果方便，可以休息一下。 |
禁止说“你已久坐X分钟”“你缺水了”“你这样会得颈椎病”“已保护视力”“你的Agent已完成”而没有真实可用事件。TASK_OPPORTUNITY 不能在真实环境出现。饮水参考仅在已审核来源、适用条件和用户选择下展示；不自动赋予毫升数。模板不得绕过 gate。模板可按明确偏好选择极简/温柔风格，不得添加医学事实。新增模板需白名单和文案审核。

## 记忆模型
| 类别 | 默认 | 处理 |
|---|---|---|
| 用户主动设置（规则开关、语言、免打扰） | 本地设置 | 由用户控制；兼容原有配置；Phase05实际存储 |
| 交互偏好（简短/温柔、通知渠道） | 会话内 | 用户显式选择；可编辑清除 |
| 反馈衍生建议 | 会话内 | 3条明确“太打扰”才产生可审阅建议；不自动改变阈值 |
| 行为历史 | 不保存 | Phase05独立 opt-in；unknown 不算0，不保存原始输入 |
| 长期偏好 | 不保存 | 独立 opt-in + review/save；Phase04仅内存 port 测试 |
| 聊天记录、个人医疗信息、工作内容 | 不采集 | 不进入模型建议接口 |
PreferenceStore port `get`, `propose`, `reviewAndSave`, `clear`, `export`；Phase04 in-memory only；重启不恢复未授权偏好。拒绝/撤销授权时丢弃待保存提议；删除历史清除依赖历史的衍生信息；全部删除清空偏好和历史并暂停。偏好优先级：显式设置 > 已确认偏好 > 默认；临时反馈不能覆盖。没有模型权限直接写入。不要把“跳过”作为健康风险、讨厌提醒或完成率证据。

## 可选模型建议：严格结构化、无工具执行
P1基础仅 fake model。P0核心无需真实模型、账号、API key、网络、付费依赖。建议模型输入：
```json
{"schema_version":1,"request_id":"synthetic-req-01","snapshot_revision":21,"eligible_kinds":["movement","eye"],"allowed_template_ids":["MOVE_WITH_EYE","BREAK_WITH_RELATED"],"coarse_context":"active_estimate","style":"brief","allowed_timing_hints":["NOW","NEXT_ALLOWED_OPPORTUNITY"]}
```
输出：
```json
{"schema_version":1,"request_id":"synthetic-req-01","snapshot_revision":21,"template_id":"MOVE_WITH_EYE","timing_hint":"NOW","rationale_code":"MATCH_STYLE"}
```
Allowed rationale: MATCH_STYLE, COMPATIBLE_BREAK, CONTEXT_OPPORTUNITY, DEFAULT. Strict JSON no extra keys, max 2KB output, enum + current candidate compatibility + request/revision/token binding. Reject raw text, medical number/claim, tool/command, permission change, arbitrary delay, unknown template, references to previous contexts. Allowed timing preference never creates delay outside scheduler's approved budget. Validate current gate again after advice; timeout 1500ms, 1 in flight, no retry; failure/late response uses deterministic template. No UI response derived from arbitrary model text. Fake provider explicitly synthetic; no network. A real provider requires separate design: explicit disclosure of data flow, separate consent, key storage, provider selection, logs/redaction, budget, error/abuse testing, user-facing off switch; future chat must add medical boundaries and response testing. Never claim Phase04 already contains natural conversation or real LLM.
