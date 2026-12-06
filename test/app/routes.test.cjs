const test = require('node:test')
const assert = require('node:assert/strict')
const { ROUTES, ROUTE_IDS, DEFAULT_ROUTE, isRoute, parseRoute } = require('../../app/routes.cjs')

test('[UI27] the route allowlist is exactly today / plan / evidence / settings', () => {
  assert.deepEqual([...ROUTE_IDS], ['today', 'plan', 'evidence', 'settings'])
  assert.equal(ROUTES.length, 4)
})

test('[UI27] ids are unique and every route carries a label, a title and a group', () => {
  assert.equal(new Set(ROUTE_IDS).size, ROUTE_IDS.length)
  for (const route of ROUTES) {
    assert.ok(route.label && route.title, `${route.id} is missing copy`)
    assert.ok(['workspace', 'preferences'].includes(route.group), `${route.id} has no group`)
    assert.ok(Object.isFrozen(route))
  }
  assert.ok(Object.isFrozen(ROUTES))
})

test('[UI27] a missing route falls back to today; an unknown route is rejected, not guessed', () => {
  assert.equal(DEFAULT_ROUTE, 'today')
  assert.equal(parseRoute(undefined), 'today')
  assert.equal(parseRoute(null), 'today')
  assert.equal(parseRoute(''), 'today')
  for (const bad of ['rhythm', 'quick', 'desktop', 'TODAY', 'settings ', 'settings\x00', 'toString', 1, true, {}, ['settings']]) {
    assert.equal(parseRoute(bad), null, `${JSON.stringify(bad)} should be rejected`)
    assert.equal(isRoute(bad), false)
  }
  for (const id of ROUTE_IDS) {
    assert.equal(parseRoute(id), id)
    assert.equal(isRoute(id), true)
  }
})

test('[UI27] the visible labels follow the approved prototype, including 节奏 for the plan route', () => {
  const labels = Object.fromEntries(ROUTES.map((route) => [route.id, route.label]))
  assert.deepEqual(labels, { today: '今日', plan: '节奏', evidence: '科学依据', settings: '设置' })
  const titles = Object.fromEntries(ROUTES.map((route) => [route.id, route.title]))
  assert.deepEqual(titles, { today: '今天的节奏', plan: '你的日常节奏', evidence: '科学依据', settings: '设置' })
})
