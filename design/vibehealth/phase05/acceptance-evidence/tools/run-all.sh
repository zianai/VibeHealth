#!/usr/bin/env bash
# 验收夹具的驱动（T-014）：依次跑各个场景，每个场景用自己的隔离 profile（临时目录，不碰真实用户数据）。
# 在仓库根目录执行：bash design/vibehealth/phase05/acceptance-evidence/tools/run-all.sh <批次>
# 批次：main | others | diagnostics
# 每个场景的原始输出在 runs/<名字>/ 与 runs/<名字>.stdout.txt、runs/<名字>.exit。
set -u
HERE="$(cd "$(dirname "$0")" && pwd)"                    # …/acceptance-evidence/tools
EVID="$(cd "$HERE/.." && pwd)"                           # …/acceptance-evidence
ROOT="$(cd "$EVID/../../../.." && pwd)"                  # 仓库根目录
TOOL="$EVID/tools/accept.cjs"
WORK="${ACCEPT_WORK:-$(cygpath -u "${TEMP:-/tmp}")/vibehealth-accept}"
mkdir -p "$WORK"
HEAD_APP="$WORK/head-app" # 用 git archive 51e3d35 导出的旧版应用（electron/ src/ package.json）
win() { cygpath -w "$1"; }
head_app() { # 确保旧版应用已导出；导不成就停，免得拿着空目录去跑
  "$HERE/export-head-app.sh" || { echo "cannot export the HEAD app" >&2; exit 1; }
}

run() { # 名字 场景 种子 [KEY=VALUE ...]；环境变量 ONLY、APP 可选
  local name="$1" scenario="$2" seed="$3"
  shift 3
  local out; out="$(win "$EVID/runs/$name")"
  local short; short="$(basename "$name")"              # 运行名只取最后一段：结果文件 accept-<运行名>.* 平铺在输出目录里
  mkdir -p "$EVID/runs/$(dirname "$name")"
  rm -rf "$EVID/runs/$name" "$EVID/runs/$name.stdout.txt" "$EVID/runs/$name.exit"
  # 输出不用 .log 结尾：仓库的 .gitignore 忽略所有 *.log，那样原始输出就进不了仓库
  local only=()
  [ -n "${ONLY:-}" ] && only=("--only=$ONLY")
  local app; app="$(win "${APP:-$ROOT}")"
  ( cd "$ROOT" && env "$@" ACCEPT_TRAY_TIMEOUT="${ACCEPT_TRAY_TIMEOUT:-5}" \
      node_modules/.bin/electron "$TOOL" --app="$app" --profile="$(win "$WORK")\\p-$short" --out="$out" \
      --seed="$seed" --scenario="$scenario" --run="$short" "${only[@]}" > "$EVID/runs/$name.stdout.txt" 2>&1 )
  local code=$?
  echo "$code" > "$EVID/runs/$name.exit"
  echo "$name: exit $code"
  return 0
}

case "${1:-}" in
  main)
    run main main "$EVID/seeds/state-non-default.json"
    ;;
  others)
    run legacy legacy "$EVID/seeds/state-non-default.json" VIBEHEALTH_LEGACY_UI=1
    run old-shape old-shape "$EVID/seeds/state-old-shape.json"
    head_app # 以下三步用旧版应用：旧版在新版存档上运行，再由新版读它写出的文件
    APP="$HEAD_APP" run head head "$EVID/seeds/state-non-default.json"
    cp "$WORK/p-head/Roaming/VibeHealth/state.json" "$EVID/seeds/state-written-by-head.json"
    ONLY=S01,S03,S05,S06,S07 run after-head main "$EVID/seeds/state-written-by-head.json"
    run lost lost "$EVID/runs/main/seeds/state-pet-below-secondary.json"
    ;;
  lost)
    # 只跑「带着丢失位置的存档重启」；种子由 main 批次的 S28 留下
    run lost lost "$EVID/runs/main/seeds/state-pet-below-secondary.json"
    ;;
  old-shape)
    run old-shape old-shape "$EVID/seeds/state-old-shape.json"
    ;;
  diagnostics)
    ONLY=D04 run diagnostics/pet-size-stages main "$EVID/seeds/state-non-default.json"
    ONLY=D05 run diagnostics/pet-size-trigger main "$EVID/seeds/state-non-default.json"
    ONLY=D06 run diagnostics/main-window-size main "$EVID/seeds/state-non-default.json"
    ONLY=D07 run diagnostics/secondary-display-coordinates main "$EVID/seeds/state-non-default.json"
    ONLY=D08 run diagnostics/pass-through-toggle-jump main "$EVID/seeds/state-non-default.json"
    head_app # 后两个诊断在旧版上重跑
    ONLY=D05 APP="$HEAD_APP" run diagnostics/head-pet-size-trigger main "$EVID/seeds/state-non-default.json"
    ONLY=D08 APP="$HEAD_APP" run diagnostics/head-pass-through-toggle-jump main "$EVID/seeds/state-non-default.json"
    ;;
  *)
    echo "usage: run-all.sh main|others|lost|old-shape|diagnostics" >&2
    exit 2
    ;;
esac
