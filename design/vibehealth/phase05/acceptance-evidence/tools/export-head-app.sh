#!/usr/bin/env bash
# 导出旧版应用，供「新旧版本互读」与旧版上的两个诊断使用（T-014）。
# 旧版 = 公开提交 51e3d35 上的 electron/、src/、package.json，与工作树里的未提交改动无关。
# 只读仓库（git archive），只写隔离的临时目录；不碰工作树，也不碰真实用户数据。
# 由 run-all.sh 在需要时调用；也可以单独执行：
#   bash design/vibehealth/phase05/acceptance-evidence/tools/export-head-app.sh
set -eu -o pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"                    # …/acceptance-evidence/tools
EVID="$(cd "$HERE/.." && pwd)"                           # …/acceptance-evidence
ROOT="$(cd "$EVID/../../../.." && pwd)"                  # 仓库根目录
WORK="${ACCEPT_WORK:-$(cygpath -u "${TEMP:-/tmp}")/vibehealth-accept}"
HEAD_APP="$WORK/head-app"
BASE=51e3d35afd413d9fc8e2048f8820041d7bd6f66b

if [ -f "$HEAD_APP/package.json" ]; then
  echo "head-app already present: $HEAD_APP"
  exit 0
fi
mkdir -p "$HEAD_APP"
git -C "$ROOT" archive "$BASE" electron src package.json | tar -x -C "$HEAD_APP"
echo "head-app exported ($BASE) to $HEAD_APP"
