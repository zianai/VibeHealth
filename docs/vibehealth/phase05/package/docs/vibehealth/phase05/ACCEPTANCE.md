# Phase 05A — 设计基线验收清单

状态：候选设计验收，等待产品负责人审阅。以下不是生产 UI 验收。

| ID | 验收项 | 本轮状态 |
|---|---|---|
| UX01 | 主窗口 IA 清楚：Today / Plan / Evidence / Settings | 原型已展示 |
| UX02 | 桌宠仍是情感入口，不被主窗口取代 | 设计约束已写 |
| UX03 | Quick Panel 仍独立，不遮挡人物和气泡 | 设计约束已写 |
| UX04 | 不重新引入悬停按钮 | 设计约束已写 |
| UX05 | 保留透明区点击穿透与人物像素命中 | 设计约束已写 |
| UX06 | 角色立绘不重绘、不替换 | 设计约束已写 |
| UX07 | 颜色来自现有品牌体系，金色克制使用 | 原型已展示 |
| UX08 | UI 字体与 Companion Voice 字体职责分离 | 规范已写 |
| UX09 | 低打扰、默认无声、不抢焦点 | 规范已写 |
| UX10 | 无健康分数、排名、连续打卡 | 规范已写 |
| UX11 | 不将电脑活动估计说成久坐/用眼时长 | 原型与规范已写 |
| UX12 | UNKNOWN 与 INACTIVITY_UNCERTAIN 有独立文案 | 规范已写 |
| UX13 | 医学审核未完成时不展示医学定论数字 | 规范已写 |
| UX14 | 跳过/推迟/关闭不进入行为历史 | 依据 PD-03 的规范已写 |
| UX15 | 计时结束不自动确认行为 | 规范已写 |
| UX16 | 权限拒绝仍可手动模式 | IA 已写 |
| UX17 | 新老用户设置迁移不擅自变更语义 | IA 已写，待 PD-01/02 |
| UX18 | 历史保留期与导出格式不擅自定值 | 待 PD-12 |
| UX19 | 支持键盘导航和清晰焦点 | 规范已写，生产实现未测 |
| UX20 | 开关/按钮具备可访问名称与状态 | 规范已写，生产实现未测 |
| UX21 | 尊重 prefers-reduced-motion | 规范已写，生产实现未测 |
| UX22 | 小字号对比度达到 WCAG 2.2 AA 目标 | 需独立对比度测量 |
| UX23 | 最小窗口尺寸下不截断主要内容 | 需生产窗口实测 |
| UX24 | 多 DPI / 多屏 / 不同缩放实测 | NOT_RUN |
| UX25 | Windows 真实 Electron 窗口渲染 | NOT_RUN |
| UX26 | macOS 真实 Electron 窗口渲染 | BLOCKED / NOT_RUN |
| UX27 | 主窗口打开/关闭不改变健康计时语义 | 生产集成未实现 |
| UX28 | Phase 02 / 03 / 04 实际接口可消费 | Phase 04 尚未实现，BLOCKED |
| UX29 | 无数据时显示 Empty / Unknown，不伪造数据 | 原型为演示数据；生产需测试 |
| UX30 | 真实桌宠立绘资产集成且比例不变 | 原型占位；生产未实现 |
| UX31 | 字体子集覆盖新增文案并保留许可 | 生产实现前检查 |
| UX32 | 立绘授权记录完整 | BLOCKED / 待产品负责人确认 |

## 视觉门禁

- Candidate baseline subject：见 `BASELINE-DECISION.md` 与 `visual-evidence/`。
- Human approval：PENDING。
- Implementation render subject：NOT_CREATED。
- Conformance：NOT_STARTED。

不得把原型截图作为生产应用运行截图；不得把“原型已渲染”写成“Electron UI 已验收”。
