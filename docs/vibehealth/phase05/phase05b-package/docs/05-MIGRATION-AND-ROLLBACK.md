# Phase 05B — Migration, Compatibility & Rollback

## 1. 用户数据保护

- 不改变 `app.getPath('userData')` 的目录策略。
- 不改变 `state.json` schema、键名、默认值或旧版 `scheduler.migrate()` 语义。
- 不迁移、不删除、不重写旧运行态；不新增行为历史或数据库。
- 旧用户已有的 reminder settings、bedtime 值、quiet/hidden 状态与窗口位置按当前代码处理。
- 不因新 UI 上线而自动启用 Context consent、历史记录、模型或任何后台采集。

## 2. 旧行为兼容

- `quiet` 继续沿用 `scheduler.setQuiet()` 的既有暂停计时行为。
- `hidden` 继续沿用 `scheduler.setHidden()` 的既有行为。
- 跳过、推迟、休息结束等行为保持当前 scheduler 实现；本阶段不修改其语义。
- 保留旧 `src/settings.html/js/css` 作为回滚/诊断 fallback，除非 Codex 证明无需改动；不直接删除。
- 新主窗口 Settings 页面只通过现有安全设置接口更新现有字段。

## 3. 窗口回滚

- 新主窗口关闭只隐藏；托盘退出仍是唯一明确退出路径。
- 若主窗口创建或加载失败，记录错误并允许回退到现有设置窗口。
- Quick Panel 无法打开主窗口时，旧设置入口必须可用。
- 桌宠窗口关闭/隐藏/退出行为不变。

## 4. Git 回滚

- 开始写入前记录 `git status --short --branch`、HEAD 和 diff baseline。
- 不 reset、clean、stash、checkout 覆盖或自动处理未知修改。
- 只回滚本任务明确产生的文件变更；不回滚其他任务或用户修改。
- 不 commit、push、PR、Release。需要提交时由产品负责人另行明确授权。

## 5. 禁止事项

- 不做 PD-01/02/03/04/07/12/13 的隐式决定。
- 不做 state.json 自动迁移或备份方案变更。
- 不新增 localStorage / IndexedDB / SQLite 持久行为历史。
- 不以“升级引导”强制改变用户既有设置。
