# Phase 05 — 现有视觉资产盘点

状态：仓库只读盘点；未进行视觉人工验收。

## 1. 角色资源

来源路径（当前仓库）：

- `src/poses/idle.png`
- `src/poses/still.png`
- `src/poses/stretch.png`
- `src/poses/sleep.png` 与 `src/poses/norm/sleep.png`
- `src/poses/rub.png`
- `src/poses/look.png`
- `src/poses/stand.png`
- `src/poses/sip.png`
- `src/poses/sheets/idle.png`
- `src/poses/sheets/still.png`
- `src/poses/sheets/sleep.png`
- `src/poses/sheets/rub.png`
- `src/poses/sheets/look.png`

`src/sprite.js` 当前姿态表：idle 8帧循环、still 6帧循环、doze/sleep 6帧循环、rub/look 6帧循环；stretch/stand/sip 当前为单帧静态路径。T-002 明确要求 stretch、stand 保持静态；不要擅自改变。

## 2. 图标

- `electron/icon.cjs` 生成围裙白圆底 + 深蓝鲸尾托盘图标。
- `assets/icon.ico` 在当前主代码中未被引用；先审查，不直接覆盖或假定它是当前正式图标。
- 原型中的鲸尾 SVG 是界面占位与比例参考，不替代生产图标。

## 3. 字体

- `src/fonts/lxgw-wenkai-medium.woff2`：霞鹜文楷 Medium 子集，约267字；项目记录其 SIL OFL 1.1 附加许可。仅按现有 web font 使用约束投递，不独立包装成可安装桌面字体。
- 新增界面文案需检查 `src/fonts/glyphs.txt` 与 `tools/build-font.cjs` 的生成方式。
- 复杂数据界面使用系统无衬线，避免小字号文楷降低可读性。

## 4. 权利与发布

- PRD / BASELINE-AUDIT 记录：角色立绘为用户提供，但仓库尚无来源或授权文件。
- 公开分发前需由产品负责人确认立绘授权范围、修改权、再分发权；未确认前不把素材打包发布到第三方市场。
- 本阶段不生成替代角色、不从其他 IP 借用角色、不引入未核验许可证的素材。

## 5. 人工审核状态

仓库 `work/active/T-002-pose-anim`、`T-003-ui-theme`、`T-004-interaction`、`T-005-bubble-theme` 当前状态均为 `awaiting-human-review`。本提案不替代这些任务的现场审查，也不把其视觉结果声明为正式批准。
