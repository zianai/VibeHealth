# VibeHealth Phase 05 — Desktop Experience

Phase 05 分两步：**05A** 定视觉基线、做交互原型（任务 T-012），**05B** 把基线落实为生产 UI（任务 T-013）。

**状态（2026-12-05）：视觉基线已获批；Phase 05B 的生产 UI 已在本机工作树里实施完，并由同一个执行者做了一轮验收收尾（T-014）：功能与兼容性可以进入人工签收，正式签收还差视觉一致性审查、人工验收和对验收发现的裁决。** 没有提交、推送或发布。

- 视觉基线：2026-12-05 批准，对象 `sha256:f611af09…`，记录在 `BASELINE-DECISION.md`
- Phase 05A（T-012）指令：「正式进入 VibeHealth Phase 05A — Desktop Experience 视觉基线与交互原型专项」；交付包 `VibeHealth-Phase05-Desktop-Experience.zip`（sha256 `d0864cf5…8dae5`），原样副本在 `package/`
- Phase 05B（T-013）指令：「根据07-CODEX-PROMPT.md提示词帮我完成」；交付包 `VibeHealth-Phase05B-Production-UI.zip`，原样副本在 `phase05b-package/`

## 先看哪几份（Phase 05B）

| 想知道什么 | 看这份 |
|---|---|
| 做了什么、改了哪些文件、怎么回滚 | `PHASE05B-IMPLEMENTATION-REPORT.md` |
| 实际运行出来长什么样 | `design/vibehealth/phase05/implementation-evidence/`，先看 `app-today.png` 与 `quick-panel.png` |
| 每条验收过没过、哪些没测 | `PHASE05B-ACCEPTANCE.md` |
| 测试与截图是怎么跑的 | `PHASE05B-TEST-LOG.md` |
| 批准的是哪一份基线 | `BASELINE-DECISION.md` |
| 接手继续做 | `PHASE05B-IMPLEMENTATION-HANDOFF.md` |
| 当初交给 Phase 05B 的要求 | `PHASE05B-HANDOFF.md` |
| 哪些产品决定还等着定 | `OPEN-DECISIONS.md` |

## 先看哪几份（Phase 05A）

| 想知道什么 | 看这份 |
|---|---|
| 候选相对现在的界面改了什么、哪些要我定 | `VISUAL-DIFF-T002-T005.md`，然后是 `OPEN-DECISIONS.md` |
| 候选实际长什么样 | `design/vibehealth/phase05/visual-evidence/overview.png`，或六张单图 |
| 原型实测的结果 | `PROTOTYPE-TEST-REPORT.md` |
| 截图是怎么来的、哈希是多少 | `VISUAL-RENDER-RECORD.md` |
| 什么时候可以开始改生产代码 | `IMPLEMENTATION-GATES.md` |
| 05A 的验收状态 | `ACCEPTANCE.md`（UX01–UX45） |

## 这里有什么

| 文件 | 内容 |
|---|---|
| `BASELINE-DECISION.md` | 批准的视觉基线：是哪一份、依据什么、包含什么、不包含什么；实现渲染的 subject |
| `PHASE05B-IMPLEMENTATION-REPORT.md` | Phase 05B 实施报告 |
| `PHASE05B-ACCEPTANCE.md` | UI01–UI42 与 G51–G58 的状态与证据 |
| `PHASE05B-TEST-LOG.md` | `npm test`、两份自检、三组截图取证的记录 |
| `PHASE05B-IMPLEMENTATION-HANDOFF.md` | T-013 的交接记录 |
| `PHASE05B-HANDOFF.md` | 05A 交给 05B 的交接记录：做完了什么、冻结了什么、没做什么、先读什么 |
| `DESIGN-SPEC.md` | 桌面体验的设计规格（0.2） |
| `DESIGN-TOKENS.md`、`DESIGN-TOKENS.json` | 统一的设计 token 与品牌视觉规范；数值沿用交付包，附审计结果和待定的修订建议 |
| `COMPONENTS-AND-ACCESSIBILITY.md` | 组件规范：每个组件的数据来源、规则、可访问性要求 |
| `IA-AND-FLOWS.md` | 信息架构，以及首次启动、老用户升级、隐私授权、设置迁移四条流程；桌宠提醒流程 |
| `VISUAL-DIFF-T002-T005.md` | 候选与现行视觉基线的 20 行对照 |
| `ENGINEERING-ALIGNMENT.md` | 设计对到真实接口上的对照，以及工程缺口 |
| `ASSET-INVENTORY.md` | 角色、图标、字体的盘点 |
| `OPEN-DECISIONS.md` | 13 条已登记的产品决定在界面上的落点；26 条新提出的设计决定 |
| `ACCEPTANCE.md` | UX01–UX45 的真实状态 |
| `IMPLEMENTATION-GATES.md` | Phase 05B 的 15 条门禁与实施顺序 |
| `VISUAL-RENDER-RECORD.md` | 渲染命令、环境、哈希、可复现性、与交付包截图的对照 |
| `PROTOTYPE-TEST-REPORT.md` | 原型实测报告 |
| `LANDING-NOTES.md` | 05A 交付包怎么落的地、包里哪些说法与仓库不符 |
| `package/` | 05A 交付包 23 个文件的原样副本，不再修改；其中 `design/vibehealth/phase05/visual-evidence/manifest.json` 就是被批准的那一份 |
| `phase05b-package/` | 05B 交付包独有 11 个文件的原样副本，不再修改；包里重复的 22 个 `approved-reference/` 文件与 `package/` 里的逐字节相同，没有再存一份 |

生产代码在仓库别处：主窗口在 `app/` 与 `electron/app-preload.cjs`，接线在 `electron/main.cjs`，快速面板在 `src/panel.*`，测试在 `test/app/`。

## 怎么看原型

直接用浏览器打开 `design/vibehealth/phase05/prototype/index.html`。地址后面加 `?view=today`、`?view=rhythm`、`?view=evidence`、`?view=settings`、`?view=quick`、`?view=desktop` 切换视图；不带参数或不认识的参数落到 Today。不需要 npm，也不联网。

原型里的数据都是演示数据。人物的位置是鲸尾圆标占位，不是新的角色设计。

## 怎么看实际的 Electron 界面

```bash
npm start
```

右键点托盘图标 →「打开 VibeHealth」，或右键点桌宠 → 快速面板 →「打开 VibeHealth」。设 `VIBEHEALTH_LEGACY_UI=1` 再启动可以对比回退模式。

## 怎么重新渲染原型截图

```bash
node node_modules/electron/cli.js design/vibehealth/phase05/tools/render-evidence.cjs \
  --prototype design/vibehealth/phase05/prototype \
  --out design/vibehealth/phase05/visual-evidence \
  --compare docs/vibehealth/phase05/package/design/vibehealth/phase05/visual-evidence
```

注意：重新渲染会覆盖 `visual-evidence/` 里的文件，`manifest.json` 的哈希会变（它带着生成时间）。那一份（`sha256:4de22ee7…`）现在只是对照用的本机重渲染，被批准的是 `package/` 里的那一份，不受影响。要保留现在的证据，先把目录另存一份。

## 怎么重新取证

```bash
npm run shot:app
npm run shot:app -- --scale=1 --out=design/vibehealth/phase05/implementation-evidence/scale-100
npm run shot:app -- --scale=1.25 --out=design/vibehealth/phase05/implementation-evidence/scale-125
```

同样会改写 `implementation-evidence/` 里的清单与哈希，`PHASE05B-IMPLEMENTATION-HANDOFF.md` 里登记的实现渲染 subject（`sha256:b388e47f…`）随之失效，T-013 的任务记录与 `BASELINE-DECISION.md` 要跟着改。后两组是强制缩放，只作对照。

## 现在的状态

- **视觉基线**：已批准，对象 `sha256:f611af09…`。本机重渲染的 `4de22ee7…` 只作对照。
- **Phase 05B 实现**：已实施（T-013）。`npm test` 316 通过、0 失败；`npm run selftest` 47 条通过；实现渲染 `sha256:b388e47f…`。**视觉一致性还没有人审**，`conformance_status` 是 `pending`。哪些验收项没有测，见 `PHASE05B-ACCEPTANCE.md`。
- **Phase 05B 验收收尾**（T-014，实施者自检，不是独立复核）：按正常启动路径实际跑了应用，UI01–UI42 里 PASS 39、PARTIAL 2、NOT_RUN 1；原始输出在 `design/vibehealth/phase05/acceptance-evidence/`。实测发现五处此前没有记录的问题：三处是旧版本就有的桌宠行为，两处出在新的主窗口上；都没有修，也没有替产品负责人决定修不修。其中影响最大的是：缩放不同的副屏上，鼠标划过桌宠时窗口会跳位。
- **原型实测**（05A）：交互能用；但 66% 的文字小于 13px、57% 低于对比度 AA、6 个开关没有名称、没有焦点样式、样式表基本没有用自带的 tokens。科学依据页在医学复核完成之前写了结论。这些在 05B 的实现里已经修掉或避开，原型文件本身没有改。
- **现行基线**：T-002、T-003、T-004、T-005 仍然都在等人审。候选相对它们有 13 处实质变更，落在主窗口与快速面板上的部分随批准一起被接受，落在桌宠一侧的部分没有实施、也没有被确认。
- **上游**：Health、Context、Companion 都没有接入运行路径；Companion 在本地有实现，没有提交、没有人审。G35 没有通过。
- **项目记忆检查**：`python <managing-vibe-project-memory>/scripts/check_project_memory.py .` 在只查恢复焦点任务的模式下通过。

## 下一步

1. 产品负责人看 `design/vibehealth/phase05/implementation-evidence/` 的实际截图，对照 `package/design/vibehealth/phase05/visual-evidence/` 里被批准的截图，逐项过 `PHASE05B-IMPLEMENTATION-REPORT.md` 第 5 节的六类差异，决定视觉一致性。
2. 做 `PHASE05B-ACCEPTANCE.md` 第 9 节列的、自动化替代不了的那几项人工验收。
3. 对验收发现 D-1 到 D-5 拿主意（`PHASE05B-ACCEPTANCE.md` 第 6 节）：哪些随本阶段修，哪些另开任务。
4. 答复 `OPEN-DECISIONS.md` 里仍然阻塞的条目。
5. 一致性有结论之后，再决定是否提交、怎么与 Phase 04 的在途改动一起集成。

Phase 04 Companion Agent 的实际接入（真实适配器、真实 Agent、改启动路径）仍不在可以开始的状态：缺改启动路径的授权、接入真实候选的授权和 G35 的实机证据，见 `PHASE05B-ACCEPTANCE.md` 第 10 节。

## 一直有效的约束

- 不提交、不推送、不发布，除非明确授权。
- 不修改正常启动路径；不把真实候选接到桌宠；不放宽发布门禁。
- 不重绘或替换角色；起身、伸懒腰保持静态。
- 不改变旧用户的提醒设置和安静 / 躲起来的语义。
- 医学复核完成之前，不以医学建议的口径展示任何数字。
