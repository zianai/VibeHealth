# Phase 05B — 生产 UI 实施门禁

Phase 05B 在以下条件满足前不得修改生产 UI：

1. 产品负责人明确批准本阶段视觉基线的精确 manifest subject，或给出修订意见并重新渲染。
2. T-002 至 T-005 的遗留视觉审核状态得到处理；至少记录哪些既有视觉/交互行为保留、哪些有意替换。
3. Phase 04 Companion Agent 有实际源码、公开接口、测试与 handoff；若仍未实现，UI 只可使用明确的 adapter placeholder，不可伪称 Agent 可用。
4. Health Engine 与 Context Engine 的真实 OS G35 仍为 BLOCKED 时，不可把真实候选干预连接到用户可见桌宠；可以使用合成数据做开发预览。
5. 对 PD-01、PD-02、PD-03、PD-04、PD-07、PD-12、PD-13、PD-14 做出记录；不要求所有 P1/P2 决策一次性完成。
6. 确认现有角色立绘的公开分发授权；若未确认，开发可在本地复用用户资产，但不得发布含该素材的公开发行包。
7. 明确 Phase 05B 的 protected_paths、迁移策略、回滚方案、Git 分支与提交边界。

## 生产实现顺序建议

A. 主窗口 shell / 路由 / 可访问性基础
B. Today + Empty/Unknown 状态
C. Plan + Settings（先按已确认的设置语义）
D. Evidence detail（连接 Health `explain` / `referenceView`，不伪造审核状态）
E. Quick Panel 与现有桌宠事件桥接
F. Companion Presenter Port（Phase 04 实际接口可用后）
G. 迁移与升级引导
H. Windows 实机视觉和交互验收；再做 macOS 独立适配与验收
