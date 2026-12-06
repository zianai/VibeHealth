# Codex 执行指令 — Phase 04

你是 VibeHealth 的核心引擎开发工程师。进入 Companion Agent V1.0 专项。此包是设计与验收输入，不是已实现代码或已通过测试证明。完整读取本包所有文件及 Phase01–03 实际工程文件与交接。优先核对真实接口、语义和版本，不能仅依据对话猜测工程状态。

## 执行顺序
1. 检查 git status、分支、未提交文件和真实 Phase02/03 API、测试、review manifest、当前应用入口；保存变更基线，禁止覆盖现有修改。记录原有测试结果及环境。若前置模块缺失，继续独立开发但联调标记 BLOCKED，合成不算真实。
2. 建立 `src/companion` 纯逻辑模块、数据政策及模板白名单。分离 planner/admission、merge/budget、reducer、controller、feedback/preference、model-advice 与共享事件写入适配器；依赖注入时钟/ID/ports。严格执行 01、02、03。
3. 实现有效候选选择、优先级与 aging、兼容合并、单槽预留、单通道、滚动预算、冷却、snooze/skip/expiry、停止/恢复；不得基于原始信号自造医学候选。不得因策略跳过或计时完成重置健康暴露。
4. 实现共享事件序列适配，确认真实 UI ack 才发 OFFERED，测试异步显示竞态、回执失败、撤权/锁屏/暂停和会话切换；构建 fake presenter、fake clock、合成 sink。无真实接入不得声称已实机验证。
5. 实现独立手动操作/用户确认事件与安全文案。真实医学数字和依据只能经 Health Engine 已审核 explain 输出。拒绝未经授权的用户行为数据。完成内存偏好 port 与显式反馈规则；长期记忆、聊天、真实模型接入仍待后续授权。
6. 实现严格的合成 model-advice port、校验、超时/异常/迟到回退；不访问网络，不创建真实 provider，不使用 API key，不允许自由文本、工具执行或医学规则写入。无模型时测试完整核心。
7. 把 05-SCENARIO-FIXTURES.json 全部转化为可执行 node:test（每组正负断言，注入时钟；禁止真实等待来伪造时序）。补齐边界/性质测试；执行项目已有 npm test、独立 companion 测试、真实联调（仅当上游可验证）。如 npm test 脚本枚举文件，应追加而不删除原有测试。记录实际命令、exit code、通过/失败/未运行，不声称未跑测试通过。
8. 在 docs/vibehealth/phase04/ 留存设计、接口差异 ADR、验收 CA01–CA44、G41–G47 门禁、实际测试日志、Phase05 交接（view model、单启动编排、权限和迁移、真实显示 ACK、数据存储、模型和连接器未完成项）。说明每项为 PASS/FAIL/BLOCKED/NOT_RUN/N/A，并附文件/测试/运行证据；N/A 要解释。对不兼容上游提出版本化方案及必要合约测试，不擅自修改医学审核状态。

## 硬约束
- 不修改现有桌宠视觉/正常启动路径，不启动第二套真实调度器；不进行实际 Coding Agent 连接、摄像头、云端服务、账号、真实 LLM 或生产发布。
- 不替换 Health Engine/Context Engine，不读取工作内容，不把无输入、休眠、任务执行、倒计时、跳过或 dismiss 作为行为完成。
- release mode 保持上游医学签审门禁；prototype/fake/synthetic 只能隔离测试，不能用于真实用户自动建议。
- 旧 quiet/hidden 迁移仍有暂停语义，未经用户重新确认不恢复采集。新规则不能擅自启用。历史、偏好持久化、模型连接分开授权。
- 不新增依赖除非明确 ADR；沿用 Electron/CommonJS + node:test 基线。仅允许本专项必要代码、测试、文档，不擅自 git commit/push/release。

## 返回报告格式
1. 基线 commit/branch、工作区状态、实际阅读的文件、接口差异和采用的设计决策。
2. 实际新增/修改文件与模块说明、可复核运行命令。
3. 场景/验收矩阵与门禁，实际测试计数、exit code、证据路径；注明 synthetic 与真实证据。
4. 已交付 vs 未实现（真实 UI、真实模型、真实 Agent 连接、持久化、医学审核、跨平台实机等）。
5. Phase05 进入条件及未闭环项；不把设计文件或占位 adapter 计为功能完成。
