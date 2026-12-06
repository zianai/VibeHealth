// 主窗口的路由白名单。导航栏、托盘与快速面板传来的 route，都先过这一份。
// 界面上给人看的字照批准的原型（今日 / 节奏 / 科学依据 / 设置）；
// 机器之间传的 id 照 Phase 05B 的数据契约（today / plan / evidence / settings）。

const ROUTES = Object.freeze([
  Object.freeze({ id: 'today', group: 'workspace', label: '今日', title: '今天的节奏' }),
  Object.freeze({ id: 'plan', group: 'workspace', label: '节奏', title: '你的日常节奏' }),
  Object.freeze({ id: 'evidence', group: 'workspace', label: '科学依据', title: '科学依据' }),
  Object.freeze({ id: 'settings', group: 'preferences', label: '设置', title: '设置' }),
])

const ROUTE_IDS = Object.freeze(ROUTES.map((route) => route.id))
const DEFAULT_ROUTE = 'today'

function isRoute(value) {
  return typeof value === 'string' && ROUTE_IDS.includes(value)
}

// 没给 route 当作 today；给了但不在白名单里的一律拒绝，不猜，也不悄悄退回。
function parseRoute(value) {
  if (value === undefined || value === null || value === '') return DEFAULT_ROUTE
  return isRoute(value) ? value : null
}

module.exports = { ROUTES, ROUTE_IDS, DEFAULT_ROUTE, isRoute, parseRoute }
