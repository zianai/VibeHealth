# VibeHealth Phase 05B — Production UI Implementation Spec

## 1. 目标

将已批准的 Quiet Atelier 视觉基线落实为 Electron 桌面应用中的生产 UI：增加正常可调整大小的主窗口，将 Today / Plan / Evidence / Settings 纳入同一信息架构，保留桌宠常驻窗口与独立 Quick Panel，并通过受控 IPC 读取当前可用数据。

本阶段不是三个引擎的集成阶段。它是**生产呈现层与桌面窗口层重构**。必须让用户清楚知道当前真实可用的功能边界。

## 2. 当前生产基线（Codex 执行前必须重查）

最后一次只读核验（2026-12-04）：

- Repository：`zianai/VibeHealth`，default branch `main`。
- HEAD：`51e3d35afd413d9fc8e2048f8820041d7bd6f66b`。
- Electron `37.10.3`，CommonJS，零运行时依赖，`electron/main.cjs` 为入口。
- 现有桌宠窗口：约 `300×360`，透明、置顶、拖动、人物可见像素命中、透明区域穿透。
- Quick Panel：独立透明小窗 `260×334`，卡片按人物可见像素轮廓定位。
- Settings：独立 `520×800` 窗口，`src/settings.html/js/css`。
- 当前生产调度器：`src/scheduler.cjs`，现有状态保存在 `state.json`。
- Health / Context 已有独立纯逻辑模块，但 README 明确说明未接正常启动路径。
- Phase 04 Companion Agent 实际实现尚未出现在公开仓库。

以上是审计快照，不是 Codex 执行时的事实保证。Codex 必须重新读取仓库、HEAD、Git status 与任务记忆。

## 3. 生产窗口架构

### 3.1 Desktop Companion

- 继续使用现有 `pet.html / pet.js / pet.css / sprite.js / poses`。
- 维持 300×360、透明、置顶、拖动、点击穿透和可见人物像素命中。
- 不改角色比例、脸、服饰、帧动画、stretch/stand 静态决定或气泡文案。
- 不重新引入悬停按钮。

### 3.2 Quick Panel

- 继续使用独立透明小窗，维持 260×334 及当前基于人物轮廓的摆位。
- 继续提供立即休息、安静、打开主窗口/设置、隐藏、退出等入口。
- 可在批准基线范围内调整布局与样式，但不能改动 `electron/figure.cjs` 的点击命中和面板定位算法。
- 不得因为新增内容而遮挡人物或气泡，也不得退回按整扇 300×360 窗口矩形定位。

### 3.3 Main Window

新增一个普通、非透明、非置顶、可调整大小的 BrowserWindow：

- 默认尺寸候选：1120×780。
- 最小尺寸候选：920×640。
- 采用系统原生窗口框架，避免本阶段引入复杂自绘标题栏。
- 左侧导航：Today、Plan、Evidence、Settings。
- 主窗口由托盘“打开 VibeHealth”及 Quick Panel 的“打开工作台”入口打开。
- `settings:open` 在生产路径中导航到主窗口 Settings 页；旧 `settings.html` 保留为回滚/诊断 fallback，不能静默删除。
- 关闭主窗口只隐藏窗口，不退出后台桌宠；退出仍由托盘明确执行。
- 不因打开/关闭主窗口而启动、停止或重置任何健康计时。

## 4. 技术实现约束

- 保留 Electron + CommonJS + 原生 HTML/CSS/JS；不引入 React、Vue、Svelte、构建工具或运行时依赖。
- 建议新增 `src/app.html`、`src/app.css`、`src/app.js`、`src/app/` 纯逻辑模块，以及独立 `electron/app-preload.cjs`。
- 新主窗口使用 `contextIsolation: true`、`nodeIntegration: false`、`sandbox: true`；使用最小权限的独立 preload，不复用桌宠窗口全部 API。
- Renderer 不得直接访问 Node、Electron、文件系统、网络或任意 IPC。
- 新 IPC 必须校验调用者是主窗口，并对白名单 route、action、setting keys 做校验。
- 所有外部/证据内容使用 `textContent` 或 DOM API 渲染；不把仓库数据拼成不可信 `innerHTML`。
- 为新页面设置严格 CSP；不加载远程脚本、远程字体或 CDN。
- 不新增数据库、行为历史或新的持久化状态。

## 5. 数据来源与视图模型

### 5.1 允许的真实数据

当前唯一接入正常启动路径的业务运行时仍是 `src/scheduler.cjs`。主窗口可以读取：

- 现有 `settings`：`eyeEnabled`、`eyeIntervalMin`、`restSec`、`postponeMin`、`standEnabled`、`standIntervalMin`、`waterEnabled`、`waterIntervalMin`、`bedtimeEnabled`、`bedtime`、`sound`、`openAtLogin`。
- 现有 `runtime`：quiet、hidden、phase、promptKind。
- 现有 scheduler 状态行：眼睛/活动/饮水开关与剩余时间。

这些必须明确标记为“当前桌宠提醒设置/旧版提醒计时”，不能包装成真实久坐、实际用眼、身体活动或饮水测量。

### 5.2 明确未知 / 未接入的状态

在 Health / Context / Companion 未完成真实接线前：

- 实际久坐时长：`null` / 未知。
- 实际屏幕视线时长：`null` / 未知。
- 实际饮水量：`null` / 未记录。
- 实际睡眠时长：`null` / 未知。
- Context 设备状态：显示“尚未接入生产路径”或“当前无法可靠判断”，不能伪造 ACTIVE。
- Health 候选提醒：不得展示真实医学候选；不得把 legacy timer 冒充 Health Engine 结果。
- Companion Agent / AI 对话：尚未实现，隐藏交互入口或明确显示不可用，不得模拟 AI 正在工作。

### 5.3 Evidence 页面

允许只读展示 `src/health/data/evidence.json` 的已登记来源元数据：ID、标题、发布机构、来源类型、来源核查状态、临床审核状态。

当前 `review_status` 为 `clinical_review_pending`，记录的 `clinical_review_status` 为 pending。UI 必须清楚展示“临床审核待完成”。

不要在未完成独立医学审核前展示 `supports_claim`、研究数字、推荐剂量/间隔或将其包装为医学建议。可展示来源标题、发布机构和“待审核”状态。

## 6. 页面行为

### Today

- 展示当前运行模式：基础桌宠提醒。
- 展示真实的提醒配置状态；若显示剩余时间，标注为旧版桌宠提醒计时。
- 上下文卡片显示“电脑活动感知尚未接入生产路径；实际用眼/久坐未知”。
- 行为历史区域显示“默认不保存行为历史”，不绘制完成率、健康分数、连续天数或虚构时间线。
- Companion 卡片只表现现有桌宠陪伴，不提供假的对话或 Agent 状态。

### Plan

- 读写现有 scheduler 支持的提醒设置。
- 所有数字标注为“你的提醒设置”，不是医学标准。
- 保持当前 DEFAULT_SETTINGS，不因新 UI 更改任何默认值。
- 饮水量目标、健康评分、未存在的运动/睡眠记录不新增。

### Evidence

- 只读显示信源登记及临床审核状态。
- 清楚区分“来源已登记/已核查”与“临床审核通过”。
- 不显示医学数值、疗效承诺或诊断性文案。

### Settings

- 常规：开机启动、提示音（现有设置）。
- 提醒：复用 Plan 设置，不重复维护两份状态。
- 安静：沿用旧版语义，开启后现有 scheduler 的计时/提示行为保持原样。
- 隐私：明确当前本地保存设置；默认不持久化行为历史；不展示不存在的云同步/摄像头/麦克风开关。
- 模型与记忆：Phase 04 未完成时不展示可操作入口。
- 不在本阶段实现 PD-01/02/03/04/07/12/13 未决项的新语义。

## 7. 视觉实现

- 精确遵循批准的 manifest subject，见 `01-BASELINE-APPROVAL.md`。
- 主窗口瓷白/暖白背景、深蓝标题与主按钮、金色少量点缀；避免每张卡片双金边。
- UI 用系统无衬线；数字使用 tabular numerals。
- 桌宠气泡继续用现有 LXGW WenKai 子集；新增中文文案必须检查 `src/fonts/glyphs.txt`，不得直接把子集当全站字体。
- 保留鲸尾品牌标记；不新增未经授权角色素材。
- 动效轻量，遵守 `prefers-reduced-motion`。
- 颜色不能作为唯一状态编码；所有开关必须有文字状态与 ARIA 属性。

## 8. 明确非目标

- 不接入 Health / Context 的实时生产事件。
- 不实现 Phase 04 Companion Agent、LLM、云端服务或记忆。
- 不做真实 OS opt-in 探测；Phase 03 G35 仍按 BLOCKED 处理。
- 不修改 `src/health/`、`src/context/`、`src/scheduler.cjs` 的规则或状态机。
- 不改提醒默认值、医学参数、证据内容、旧 quiet/hidden 语义。
- 不重绘角色、不改精灵图、不改 `electron/figure.cjs` / `electron/icon.cjs`。
- 不更改 `state.json` schema，不迁移或删除用户数据。
- 不新增依赖、不修改 `package-lock.json`。
- 不 commit、push、PR、Release 或发布。
