# VibeHealth Phase 04 — Companion Agent
2026-12-04 / V1.0 draft. 本包是供 Codex 实施的专项工程规范，不是仓库代码或通过验收的证明。

## 文件
- 01-AGENT-SPEC.md：核心架构、候选调度、状态、并发、偏好、安全和模型建议设计
- 02-INTERFACE-CONTRACT.md：Phase02/03 接口桥接与事件回执、Phase05 presenter port
- 03-SCHEDULER-POLICY.json：结构化 UX 配置与规则 ID
- 04-COMPANION-VOICE-AND-MODEL.md：模板、记忆、模型输入输出及安全约束
- 05-SCENARIO-FIXTURES.json：合成测试向量（由 Codex 转成自动化测试）
- 06-ACCEPTANCE.md：CA01–CA44 验收矩阵与 G41–G47 门禁
- 07-CODEX-PROMPT.md：实际执行指令
- README.md：使用说明

## 上游来源与边界
对照已交付的 Phase01 01-PRD.md、Phase02 04-EVENT-CONTRACT.md / 03-HEALTH-RULES.json、Phase03 02-EVENT-BRIDGE.md / 03-SIGNAL-POLICY.json。未在本轮读取最新 GitHub 工作树或运行应用，上一轮检查公开分支未见 Phase02入口，当前本地及其他分支不明。实际实现接口须由 Codex 核对；联调缺失不得用 mock 代替。未新增医学证据或变更医学阈值，医学独立审核仍待完成。

本轮独立设计选择：最多3次/滚动小时、5min冷却、45s无响应、合并上限3、1次自动 snooze 重试、10min aging、启动冷却、无输入不确定时抑制主动工作提醒、模板白名单、模型合成建议接口；均为待验证 UX/工程策略。真实模型、持续对话、长期学习及持久化未在本轮实现。保持原启动路径，Phase05统一集成。可直接把此 ZIP 和此前专项文档交给现有项目的独立 Codex 会话执行。
