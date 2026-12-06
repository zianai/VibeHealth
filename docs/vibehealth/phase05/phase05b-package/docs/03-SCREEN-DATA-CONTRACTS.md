# Phase 05B — Screen & Data Contracts

## 1. 全局状态标签

| 标签 | 语义 | 允许展示 | 禁止展示 |
|---|---|---|---|
| 当前提醒设置 | 旧版 scheduler 的用户设置 | 开关、间隔、计划时间 | 医学标准 |
| 桌宠提醒计时 | legacy scheduler 的剩余计时 | 剩余时间、当前提示 | 实际久坐/视线时长 |
| 尚未接入 | 源码存在但未进入正常启动路径 | 明确的未接入提示 | “正在检测” |
| 未知 | 没有可靠信号 | 未知、无法判断 | 0分钟、已休息 |
| 待临床审核 | 证据已登记但未完成独立审核 | 来源标题、发布机构、审核状态 | 医学认证、医学推荐数字 |
| 未启用 | 用户未开启当前提醒 | 关闭状态 | “未完成”“失败” |

## 2. Today

### 内容区

1. 页面标题：“今天的节奏”。
2. 当前运行模式卡：“基础桌宠提醒”。
3. 上下文卡：`电脑活动感知尚未接入生产路径；实际用眼与久坐状态未知。`
4. 提醒卡片：眼睛、身体活动、饮水，数据只来自 legacy scheduler 的真实设置。
5. 当前提示卡：若 `runtime.phase === prompt`，展示现有 `presentation.bubble` 文案与状态；不自行构造医学候选。
6. 记录卡：`默认不保存行为历史。推迟、跳过、关闭不会被记账。`
7. Companion 卡：显示现有桌宠角色和陪伴说明；没有 AI chat 状态。

### Empty / Unknown

当某一数据缺失时必须展示解释性空状态，不允许使用原型演示中的 `02h14m` 或其他固定数字。`actual_*` 均为 null 时，UI 不得计算或填充。

## 3. Plan

只维护 legacy scheduler 已支持的键：

| 功能 | 设置键 | 当前默认值（只读基线；不得改动） |
|---|---|---|
| 眼睛提醒 | `eyeEnabled`, `eyeIntervalMin`, `restSec`, `postponeMin` | true / 20 / 20 / 5 |
| 起身提醒 | `standEnabled`, `standIntervalMin` | false / 60 |
| 饮水提醒 | `waterEnabled`, `waterIntervalMin` | false / 45 |
| 睡前收尾 | `bedtimeEnabled`, `bedtime` | true / 23:00 |

以上仅为当前仓库 `src/scheduler.cjs` 的既有默认值，不是医学建议。旧安装已保存的值必须原样保留。

不增加饮水毫升目标、健康总分、步数、运动量、睡眠检测等当前不存在的数据。

## 4. Evidence

读取 `src/health/data/evidence.json` 的只读安全字段：

- `id`
- `title`
- `publisher`
- `publication_year`
- `evidence_type`
- `source_check_status`
- `clinical_review_status`

不得在本阶段展示 `supports_claim`、`study_details` 或参数数值。页面总提示：`来源已登记不等于医学审核通过。当前临床审核仍待完成。`

如实现展开项，仅展示来源元数据和“待审核”说明；外部 URL 打开不是本阶段必需功能。

## 5. Settings

- 开机启动：`openAtLogin`。
- 提示音：`sound`。
- 眼睛/活动/饮水/睡前提醒：与 Plan 复用同一设置状态。
- 安静模式：复用 `runtime.quiet` / `scheduler.setQuiet`，保持旧版暂停计时语义。
- 本地数据说明：设置存于本机；行为历史默认不持久化；不提供虚构的导出/云同步/摄像头/麦克风开关。

## 6. Quick Panel

维持独立窗口与现有尺寸。动作白名单：

- 立即休息（复用现有 `rest:start`）。
- 安静/结束安静（复用 `quiet:set`）。
- 打开工作台（新增 `main-window:open`，route 只能是 `today` / `plan` / `evidence` / `settings`）。
- 设置（打开主窗口 Settings route）。
- 隐藏桌宠（复用 `pet:hidden`）。
- 退出（复用 `app:quit`）。

不得通过 renderer 传入任意 IPC channel、任意文件路径或任意 scheduler action。

## 7. 事件与更新

- 主窗口首次加载调用 `getSnapshot()`。
- 后续状态更新使用可取消订阅的 `onSnapshot(callback)`。
- 每次订阅必须提供 unsubscribe；窗口销毁时清理 listener。
- 不在每个页面独立创建高频 interval；复用主进程现有广播。
- 倒计时显示可在 renderer 侧做纯展示插值，但不得改变 scheduler 状态或回写剩余时间。
