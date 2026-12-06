# Phase 05B — Production UI Acceptance Matrix

状态：待 Codex 实施与验证。不得预先标 PASS。

| ID | 验收项 | 通过条件 |
|---|---|---|
| UI01 | 视觉基线绑定 | 精确绑定 `sha256:f611af097dbe6ae83b6b71d1b3b8d20203ab0476556604f0de4377207f16b7f0` |
| UI02 | 主窗口创建 | 正常 Electron BrowserWindow 可打开、可调整大小 |
| UI03 | 导航 | Today / Plan / Evidence / Settings 四个页面可键盘和鼠标切换 |
| UI04 | 主窗口复用 | 多次打开只复用一个主窗口，不重复创建 |
| UI05 | 托盘入口 | 可从托盘打开工作台与设置页 |
| UI06 | Quick Panel 入口 | 可从右键面板打开工作台 |
| UI07 | 主窗口关闭 | 关闭只隐藏，不退出后台桌宠 |
| UI08 | 明确退出 | 托盘退出仍可完整退出应用 |
| UI09 | 桌宠保留 | 300×360、透明、置顶、拖动、像素命中、穿透行为无回归 |
| UI10 | Quick Panel 定位 | 继续贴人物可见轮廓，不遮人物/气泡，不退回窗口矩形定位 |
| UI11 | 角色资产 | 现有蓝发鲸尾立绘和姿态资源不重绘、不替换 |
| UI12 | 旧提醒默认值 | 与现有 `DEFAULT_SETTINGS` 完全一致 |
| UI13 | 旧用户设置 | 原 `state.json` 设置读写保持兼容 |
| UI14 | Quiet 语义 | 继续调用现有 scheduler quiet 语义，不擅自改成仅静音 |
| UI15 | Hidden 语义 | 保持现有 hidden 语义 |
| UI16 | 今日数据 | 仅展示真实 legacy scheduler 设置/状态，不生成虚构历史 |
| UI17 | 久坐/用眼 | 不显示实际久坐或视线分钟数 |
| UI18 | Context 未接入 | 显示 UNKNOWN / NOT_CONNECTED，不显示假 ACTIVE |
| UI19 | Health 未接入 | 不展示 Health Engine 的实时候选提醒 |
| UI20 | Companion 未实现 | 不展示假 AI 聊天、模型状态或 Agent 运行状态 |
| UI21 | Evidence 列表 | 来源元数据来自真实 evidence.json |
| UI22 | 医学审核状态 | 明确展示 clinical_review_pending；不把 source_checked 等同临床通过 |
| UI23 | 医学数值 | 未审核数值不作为医学建议显示 |
| UI24 | 设置写入 | 仅更新 scheduler 已支持的白名单字段 |
| UI25 | 行为历史 | 默认不持久化；不新增行为历史存储 |
| UI26 | IPC sender 校验 | 新 IPC 拒绝非主窗口 sender |
| UI27 | Route allowlist | 只允许 today / plan / evidence / settings |
| UI28 | Action allowlist | 不允许 renderer 传入任意 scheduler action |
| UI29 | Context isolation | 新主窗口 contextIsolation=true、nodeIntegration=false、sandbox=true |
| UI30 | 最小 preload | 新主窗口只暴露必要 API，不暴露 fs / ipcRenderer / 任意通道 |
| UI31 | CSP | 不加载远程脚本、CDN、远程字体或未授权资源 |
| UI32 | DOM 安全 | 仓库数据使用 textContent/DOM API，不拼接不可信 HTML |
| UI33 | 键盘导航 | 所有导航、开关、输入、对话框可键盘操作 |
| UI34 | 可访问名称 | 所有开关/按钮有名称、状态和焦点指示 |
| UI35 | Reduced Motion | 尊重 `prefers-reduced-motion` |
| UI36 | 对比度 | 主要文本达到 WCAG 2.2 AA 目标；金色不承担正文信息 |
| UI37 | 最小窗口 | 920×640 下主要操作不截断 |
| UI38 | 高 DPI | Windows 100% / 125% / 150% 缩放至少实测一组；其余未测如实标记 |
| UI39 | 自动化回归 | `npm test` 退出码 0，旧 legacy / health / context 测试不回退 |
| UI40 | Electron 自检 | `npm run selftest` 对新主窗口、Quick Panel、设置映射完成自检；无 Electron 二进制则 BLOCKED |
| UI41 | 实际渲染证据 | 保存 Electron 实际截图、viewport、平台、Electron 版本及 SHA-256 manifest |
| UI42 | 视觉一致性审查 | review 绑定 approved baseline subject 与 implementation render subject；未审前不得写 conformance PASS |

## 工程门禁

| Gate | 要求 | 通过证据 |
|---|---|---|
| G51 Baseline approval | 精确批准基线并写入 T-009 决策记录 | `01-BASELINE-APPROVAL.md` + 仓库决策记录 |
| G52 Desktop shell | 主窗口、路由、托盘、Quick Panel 入口正常 | Electron selftest + 截图 |
| G53 Compatibility | 旧设置、默认值、quiet/hidden 语义不变 | scheduler regression + migration assertions |
| G54 Data & medical boundary | 无假数据、无未经审核医学数字、无伪造 Agent | 数据契约测试 + 静态检查 |
| G55 Security & accessibility | IPC、preload、CSP、键盘与屏幕阅读器基础要求 | 自动化测试 + 手动检查记录 |
| G56 Regression | 原测试全绿，新测试全绿 | `npm test` 原始输出 |
| G57 Platform visual evidence | 目标 Windows Electron 实机截图及 DPI/多屏检查 | 真实运行截图；未测标 BLOCKED/NOT_RUN |
| G58 Handoff & scope | 文档、任务、决策、差异与下一步齐全 | T-010 handoff / report |

## 不可替代的人工验收

- 桌宠视觉、气泡可读性、Quick Panel 与人物距离、鼠标穿透手感。
- Windows 多屏、不同缩放、窗口失焦/隐藏/恢复的实际使用体验。
- 实际 Electron 截图与批准原型的视觉一致性。

Chromium 原型截图、纯单测、源码静态检查都不能替代这些验收。
