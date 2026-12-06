# Phase 05 — 信息架构与交互流程

状态：设计提案，待确认

## 1. 导航结构

```text
VibeHealth
├── Desktop Companion（常驻桌面角色）
│   ├── Idle / Ambient
│   ├── Companion Bubble
│   └── Quick Panel（右键）
└── Main Window（普通可调整大小窗口）
    ├── Today
    ├── Plan
    ├── Evidence
    └── Settings
        ├── General
        ├── Reminders
        ├── Work & Focus
        ├── Privacy & Data
        ├── Appearance & Accessibility
        └── Model & Memory（未实现时不展示可操作控件）
```

## 2. 关键流程

### 2.1 首次启动（候选）

1. 欢迎：说明“陪你工作，也陪你休息”；强调本地优先、无账号、核心功能离线运行。
2. 选择要使用的提醒类型：眼睛、身体活动、饮水、睡前。非必要不强制填写。
3. 选择电脑活动估计权限；解释“电脑活动估计不等于坐姿或视线检测”。允许拒绝并进入手动模式。
4. 选择提醒节奏；所有数字明确标记为“你的设置”或“产品默认”，不称医学标准。
5. 进入桌面陪伴；用户可跳过、稍后设置。

### 2.2 老用户升级（待 PD-13 / PD-01 / PD-02）

- 保留旧 `state.json` 中可识别设置值与旧含义；迁移前备份。
- 只在语义确有变化时解释一次，不强迫用户重新配置所有选项。
- “安静/隐藏时是否暂停计时”须尊重旧用户已形成的行为语义；不得在未确认前自动恢复后台采集。
- 迁移失败保留原文件；可恢复键恢复，无法解释的运行态归零并提示，不静默覆盖。

### 2.3 桌宠提醒

```text
Health candidate
  -> Context / user mode gate
  -> Scheduler chooses one eligible intervention
  -> Bubble shown without stealing focus
  -> user: accept / snooze / skip / dismiss
  -> if accepted: optional timer
  -> timer finished != action completed
  -> optional one-time, non-blocking confirmation
```

### 2.4 Quick Panel

- 从人物右键打开；面板按可见像素轮廓定位，不压人物与气泡。
- 显示当前上下文及规则状态；UNKNOWN 必须可见。
- 主要操作：立即休息、安静/专注/暂停；次要操作：打开主窗口、设置、隐藏、退出。
- 不增加悬停按钮；保持人物可见像素命中与透明区域穿透。

### 2.5 Today

- 无持久历史时：显示“本次会话”与临时状态，不展示“今天完成率”。
- 开启记录后：仅展示用户主动确认的具体行动；不记录跳过、推迟、关闭。
- 对每个值展示来源质量：observed / inferred / self_reported / unknown。

### 2.6 Evidence

- 点击“为什么提醒我”进入对应规则详情。
- 展示：规则名称、触发原因、来源、来源类型、适用人群、局限、审核状态。
- 若医学复核未完成：不对用户展示候选数字作为医学结论；可显示用户自行设定的间隔。

### 2.7 手动模式

- 用户显式开始/结束手动工作时段；这是 user_control 自报，不是 OS 观测。
- 手动工作时段只向前生效，不回填过去时间。
- UI 明确标记“手动工作时段”，不称“检测到你在工作”。

## 3. 页面布局建议

- 主窗口：1120×780 初始候选，最小 920×640；左侧导航约 216px，内容区弹性布局。
- Quick Panel：沿用 260×334 现有窗口，不在 Phase 05A 修改其实际尺寸。
- Pet Window：沿用 300×360，不在 Phase 05A 改动人物位置和点击逻辑。
- Settings：提议并入主窗口，取代当前独立设置窗口；这是需产品负责人确认的交互变化。

## 4. 原型视图

`design/vibehealth/phase05/prototype/index.html`：

- `?view=today`
- `?view=rhythm`
- `?view=evidence`
- `?view=settings`
- `?view=quick`
- `?view=desktop`

原型数据均为静态演示，不连接真实用户数据或任何引擎。
