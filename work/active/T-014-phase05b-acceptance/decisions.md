# T-014 决策记录

只记下游工作依赖、且代码与 Git 解释不了的选择。条目格式照项目记忆协议。编号顺写，后面引用时写「T-014 决策 N」。

## 1. 指令里的「T-010」在本机指 T-013

- Question: 指令要求检查并更新「T-010 任务记录」「T-010 实际实施报告」，而本机的 T-010 是 Companion Agent。
- Decision: 按 T-013 核验与更新；`work/active/T-010-companion-agent/` 的记录一个字不动。
- Subject or revision: T-013 与 T-010 的 `task.yaml`。
- Scope and conditions: 整条指令说的都是 Phase 05B。交付包是对公开仓库 51e3d35 写的，那边把 Phase 05B 的实施任务叫 T-010；本机的 T-010 自 2026-12-04 起是 Companion Agent，这处编号映射在 T-013 决策 3 里早有记录。产品负责人若确实指 Companion Agent 的记录，需要另行说明。
- Not decided: 无。
- Authority or source: direct human instruction（本轮）；T-013 决策 3。

## 2. 复核身份：实施者自检，不是独立第三方

- Question: 指令要求「独立验收」，但执行验收的与实施 T-013 的是同一个执行者会话。
- Decision: 如实记为实施者自检。T-013 复核记录的 `mode` 写 `implementer_self_review`，`actor_modified_subject: true`。独立性只体现在一点上：不采信上一轮的任何结论，所有证据重新取得。要不要另请独立复核、以及签收，由产品负责人定。
- Subject or revision: `work/active/T-013-phase05b-production-ui/review.md`。
- Scope and conditions: `AGENTS.md` 要求把 implemented、tested、independently verified、human-accepted 分开说；只有高风险验证才强制 independent_actor，T-013 是 low risk。协议的复核记录用 `mode` 与 `actor_modified_subject` 表达身份，这里不占用 `independent_actor`。
- Not decided: 是否需要真正的独立复核。视觉一致性必须有人审，这一点不因本记录改变。
- Authority or source: `AGENTS.md` 的 Claims 与 Adaptive Overlays。

## 3. 状态口径：PASS / PARTIAL / BLOCKED / NOT_RUN

- Question: 上一轮用的是 PASS / FAIL / BLOCKED / NOT_RUN，外加「有保留的 PASS」「部分通过」。
- Decision: 改用指令给的四档。通过条件只有一部分有实测证据、其余没测的，降为 PARTIAL；没有实测的（包括只有源码断言的）是 NOT_RUN；想测但被环境或门禁挡住的是 BLOCKED。若出现实测不通过，用 FAIL 并单独说明——它不在指令的口径里，但不能因此不报。
- Subject or revision: `docs/vibehealth/phase05/PHASE05B-ACCEPTANCE.md`。
- Scope and conditions: 指令写明「不可用源码存在替代功能实测」。上一轮的 UI08（托盘退出）、UI35（减少动画）只有静态证据，UI05（托盘入口）是直接调菜单项；这轮都要补功能实测。
- Not decided: 无。
- Authority or source: direct human instruction（本轮）。

## 4. 验收期间不改实现，缺陷只记录

- Question: 验收中发现问题要不要顺手修。
- Decision: 不修。`app/`、`electron/`、`src/`、`test/`、`package.json` 与实现渲染证据都列在本任务的 `protected_paths` 里；发现的缺陷记进未解决问题与回滚方案。
- Subject or revision: T-013 的 `implementation_render_subject` 与交接 subject。
- Scope and conditions: 改实现会让实现渲染清单（里面记着 16 个源文件的哈希）与 T-013 的交接 subject 失效，被验收的对象就变了；本轮指令也写明不新增功能。
- Not decided: 无。
- Authority or source: direct human instruction（本轮）；`AGENTS.md` 的 Claims（结论绑定精确对象）。

## 5. 功能实测的做法：正常启动路径加进程外的观察点

- Question: 上一轮的自检走的是 `--selftest` 模式——不建托盘、不读磁盘上的 `state.json`、不碰登录项；托盘、退出、旧 `state.json` 的兼容因此只有静态证据或直接调函数的证据。
- Decision: 另写一个验收夹具，放在产品代码之外。它在加载产品的主进程脚本之前，用 Electron 自己的接口把应用名、应用路径与用户数据目录指到临时目录（隔离的用户数据），并包一层 `Tray.prototype.setContextMenu`，以取得真实的托盘与菜单对象；测穿透时替换 `screen.getCursorScreenPoint` 来驱动命中判定。产品脚本一个字节不改，走的是正常启动路径。
- Subject or revision: `design/vibehealth/phase05/acceptance-evidence/tools/`。
- Scope and conditions: 不移动用户的真实鼠标，不点击桌面；不拨「开机启动」开关（真实模式下它会写系统的登录项）。原生托盘菜单尽量用 Windows UI Automation 的 Invoke 触发；不行就退回直接调菜单项的 `click`，并如实写明用了哪一种。
- Not decided: 无。
- Authority or source: 执行者的取舍；指令「检查 Electron selftest 的副作用后，在安全条件下执行」。

## 6. 两套 G51–G58

- Question: T-012 的 `IMPLEMENTATION-GATES.md` 与 Phase 05B 交付包的 `06-ACCEPTANCE.md` 各有一套 G51–G58，内容不同。
- Decision: 逐项核验按交付包那套（Baseline approval … Handoff & scope）。T-012 那套是进入 Phase 05B 实施的前置条件（G51–G65），仍未关闭的条目在收尾判断里单独列出。
- Subject or revision: 两份文档。
- Scope and conditions: 指令说的「Phase 05B 的 UI01–UI42」「G51–G58 工程门禁」出自交付包的验收矩阵。两套编号撞号是记录里的事实，不能只报一套。
- Not decided: 无。
- Authority or source: 两份文档本身。

## 7. 托盘菜单的原生路径是机会式的

- Question: 程序化调用 `tray.popUpContextMenu()` 时，菜单有时弹出、有时什么都不出现。
- Decision: 不去抢系统的前台权限。弹出位置显式给在主屏右下角（不带参数时菜单会弹在用户鼠标所在的地方）；Electron 45.6.1 的实现是 `SetForegroundWindow` 成功才弹菜单，弹出来就由 UI Automation 在菜单窗口里按文字触发，弹不出来就调用菜单项上产品挂的处理函数。每一步实际走了哪条路径都写进结果。
- Subject or revision: `acceptance-evidence/tools/accept.cjs` 的 `invokeTray`、`tools/tray-invoke.ps1`。
- Scope and conditions: 依据是 Electron v45.6.1 `shell/browser/ui/win/notify_icon.cc` 的源码。注入按键或 `AttachThreadInput` 会抢用户桌面的焦点，没有用。定稿的主场景里 6 次都是原生路径。
- Not decided: 系统级的「右键点托盘图标」没有模拟。
- Authority or source: 执行者的取舍；任务的非目标「不移动用户的真实鼠标」。

## 8. 拖动用页面里派发的鼠标事件

- Question: 用 `webContents.sendInputEvent` 模拟拖动，桌宠不动。
- Decision: 改为在页面里派发带真实屏幕坐标的鼠标事件，走产品的完整拖动链路。原因是产品的拖动逻辑读 `screenX / screenY`，而 `sendInputEvent` 送进去的事件这两个值恒为 0（诊断 D03 查到）。
- Subject or revision: `accept.cjs` 的 `dragPetTo`。
- Scope and conditions: 除系统鼠标输入本身之外都是产品的原样代码（页面处理 → IPC → 主进程移动并夹取窗口 → 落盘）。落点差 2 像素以上时会再拖一次，因为窗口在两块缩放不同的屏幕之间移动时落点可能不是要的那个。
- Not decided: 无。
- Authority or source: 执行者的取舍。

## 9. 穿透检查按真实光标的路径取值

- Question: 怎样在不移动用户鼠标的前提下，判断真实鼠标能不能点到桌宠。
- Decision: 先用系统 API 量出窗口此刻实际的物理位置，把人物中心换算成物理坐标，再用 Electron 自己的换算（`screen.screenToDipPoint`，取整）得到产品会看到的光标位置，喂给产品；并断言这个位置与窗口位置对得上。另在两种穿透状态下各量一次窗口位置，位置不一致就是缺陷。
- Subject or revision: `accept.cjs` 的 `passThroughCheck`。
- Scope and conditions: 直接按显示器缩放折算物理坐标在副屏上对不上，所以改成先量再用 Electron 的换算。带小数的坐标不能直接喂：产品的像素命中查表用的是整数下标。
- Not decided: 无。
- Authority or source: 执行者的取舍。

## 10. 发现即不成立

- Question: 实测发现问题时，夹具的步骤状态怎么写。
- Decision: 把缺陷写成对应步骤的断言不成立（步骤状态 `FAIL`），其余测量先做完再判，现场数据写进结果的观察列表。验收矩阵里不用 FAIL 这一档，问题进「发现」一节。
- Subject or revision: 主场景的 S27、S28；`PHASE05B-ACCEPTANCE.md` 第 2、6 节。
- Scope and conditions: 这样 `runs/main/` 的总状态是 `FAILED`，读结果的人需要知道这是设计使然。
- Not decided: 无。
- Authority or source: T-014 决策 3。

## 11. 收尾判断

- Question: Phase 05B 是否具备正式签收条件；是否允许进入 Phase 04 Companion Agent 实际开发。
- Decision: 记为「功能与兼容性层面可以进入人工签收，尚不具备正式签收条件」；「不允许进入实际接入（真实适配器、真实 Agent、改启动路径）」。
- Subject or revision: `PHASE05B-ACCEPTANCE.md` 第 1、10 节。
- Scope and conditions: 依据都是仓库里已记下的事实：UI42 没有人审；人工验收没有做；T-010 的任务记录写明缺改启动路径的授权、G35 的实机证据、接入真实候选的授权，且任务状态是 `awaiting-human-review`。实施中途的「继续」只是让我接着做，不构成这三样授权。
- Not decided: D-1 到 D-5 修不修、排在哪；是否另请独立复核。都由产品负责人定。
- Authority or source: `work/active/T-010-companion-agent/task.yaml`；`docs/vibehealth/phase05/IMPLEMENTATION-GATES.md`；`AGENTS.md` 的 Working Boundary。
