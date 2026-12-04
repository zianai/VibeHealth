'use strict'
// HE14–HE16、HE36、HE37、S09：模式（专注 / 安静 / 暂停 / 隐藏）、授权与隐私。

const test = require('node:test')
const assert = require('node:assert/strict')
const { createHarness, R01, R02, R04, ALL_RULES } = require('./helpers.cjs')

const MIN = 60 * 1000
const codes = (h) => h.rejected.map((item) => item.code)

test('S09 / HE15: focus keeps the authorised estimate running but suppresses automatic display', () => {
  const h = createHarness({ rules: [R01] })
  h.send('USER_MODE_CHANGED', { mode: 'focus', enabled: true })
  h.work(20 * MIN)
  const candidate = h.candidate(R01)
  assert.ok(candidate, 'the rule still becomes due while focus is on')
  assert.equal(candidate.offer_eligible, false)
  assert.ok(candidate.suppress_reasons.includes('FOCUS_QUIET_ACTIVE'))
  assert.equal(h.state.rules[R01].exposure_since_opportunity_ms, 20 * MIN, 'focus does not stop the estimate')
  const blocked = h.offer(R01)
  assert.equal(blocked.accepted, false)
  assert.equal(blocked.diagnostics[0].code, 'OFFER_NOT_ELIGIBLE')
  h.send('USER_MODE_CHANGED', { mode: 'focus', enabled: false })
  assert.equal(h.candidate(R01).offer_eligible, true)
  assert.equal(h.evaluate().candidates.length, 1, 'leaving focus yields exactly one offer, not a backlog')
})

test('HE15: pause stops collection, ends the segment and starts a fresh one on resume', () => {
  const h = createHarness({ rules: [R01] })
  h.work(20 * MIN)
  assert.ok(h.candidate(R01))
  h.send('USER_MODE_CHANGED', { mode: 'pause', enabled: true })
  assert.equal(h.candidate(R01), null, 'the pending candidate is withdrawn')
  assert.equal(h.state.rules[R01].exposure_since_opportunity_ms, 0)
  const snapshot = JSON.stringify(h.state.exposure)
  h.clock.advance(5 * MIN)
  h.send('WORK_INTERVAL', { from_ms: h.clock.monotonicMs - 5 * MIN, to_ms: h.clock.monotonicMs, device_state: 'ACTIVE_ESTIMATE', work_window: true })
  assert.equal(codes(h).pop(), 'PAUSED_COLLECTION_FORBIDDEN', 'no automatic collection while paused')
  h.send('ACTION_REPORTED', { action_id: 'a-paused', action_kind: 'look_away', attributes: { duration_ms: 20000, looked_far_confirmed: true } })
  assert.equal(codes(h).pop(), 'PAUSED_COLLECTION_FORBIDDEN', 'behaviour is not written in the paused state')
  assert.equal(JSON.stringify(h.state.exposure), snapshot)
  h.send('USER_MODE_CHANGED', { mode: 'pause', enabled: false })
  h.work(19 * MIN)
  assert.equal(h.candidate(R01), null, 'the resumed observation segment starts from zero')
  h.work(1 * MIN)
  assert.ok(h.candidate(R01))
})

test('HE15: quiet behaves like focus for display', () => {
  const h = createHarness({ rules: [R01] })
  h.send('USER_MODE_CHANGED', { mode: 'quiet', enabled: true })
  h.work(20 * MIN)
  assert.ok(h.candidate(R01).suppress_reasons.includes('FOCUS_QUIET_ACTIVE'))
  assert.equal(h.state.exposure.session_work_ms, 20 * MIN)
})

test('HE16: hidden is not pause; it only needs the user to allow notifications', () => {
  const h = createHarness({ rules: [R01] })
  h.send('USER_MODE_CHANGED', { mode: 'hidden', enabled: true })
  h.work(20 * MIN)
  const hidden = h.candidate(R01)
  assert.ok(hidden)
  assert.equal(hidden.offer_eligible, false)
  assert.deepEqual(hidden.suppress_reasons, ['HIDDEN_NOTIFICATIONS_DISALLOWED'])
  assert.equal(h.state.rules[R01].exposure_since_opportunity_ms, 20 * MIN, 'hidden does not stop the estimate')
  h.send('CONSENT_CHANGED', { notifications: true })
  assert.equal(h.candidate(R01).offer_eligible, true, 'with notifications allowed, a hidden pet may still notify')
})

test('HE36: without work proxy consent nothing is collected', () => {
  const h = createHarness({ rules: [R01], begin: false })
  h.send('SESSION_BEGIN', { device_state: 'ACTIVE_ESTIMATE', consent: { work_proxy: false, history_opt_in: false, notifications: false }, work_window: false, zone: 'Synthetic/Fixed' })
  h.clock.advance(60000)
  const result = h.send('WORK_INTERVAL', { from_ms: 0, to_ms: 60000, device_state: 'ACTIVE_ESTIMATE', work_window: true })
  assert.equal(result.accepted, false)
  assert.equal(result.diagnostics[0].code, 'CONSENT_WORK_PROXY_MISSING')
  assert.equal(h.state.exposure.session_work_ms, 0)
  h.clock.advance(60 * MIN)
  assert.equal(h.evaluate().candidates.length, 0, 'without consent no rule ever becomes due')
  h.send('CONSENT_CHANGED', { work_proxy: true })
  assert.equal(h.evaluate().candidates.length, 0, 'granting consent later does not backfill the time before it')
})

test('HE36: withdrawing consent ends the observation segment and cancels pending candidates', () => {
  const h = createHarness({ rules: [R01, R02] })
  h.work(20 * MIN)
  assert.ok(h.candidate(R01))
  h.send('CONSENT_CHANGED', { work_proxy: false })
  assert.equal(h.candidate(R01), null)
  assert.equal(h.state.rules[R01].exposure_since_opportunity_ms, 0)
  assert.equal(h.state.rules[R02].exposure_since_opportunity_ms, 0)
  const before = h.state.exposure.session_work_ms
  h.clock.advance(60000)
  h.send('WORK_INTERVAL', { from_ms: h.clock.monotonicMs - 60000, to_ms: h.clock.monotonicMs, device_state: 'ACTIVE_ESTIMATE', work_window: true })
  assert.equal(codes(h).pop(), 'CONSENT_WORK_PROXY_MISSING')
  assert.equal(h.state.exposure.session_work_ms, before, 'nothing is measured in the background after withdrawal')
})

test('HE37: behaviour history is not persisted by default', () => {
  const h = createHarness({ rules: [R04] })
  const config = h.state.config
  config.work_window = true
  const result = h.send('ACTION_REPORTED', { action_id: 'a-1', action_kind: 'drink', attributes: { volume_ml: 200, intake_basis: 'direct_drinking_water' } })
  assert.equal(result.accepted, true)
  assert.deepEqual(h.effects, [], 'no storage effect without opt-in')
  assert.equal(h.state.context.consent.history_opt_in, false)
})

test('HE37: with opt-in only minimal fields leave the engine, and deleted history is not rebuilt', () => {
  const h = createHarness({ rules: [R04] })
  h.send('CONSENT_CHANGED', { history_opt_in: true })
  const reported = h.send('ACTION_REPORTED', { action_id: 'a-2', action_kind: 'drink', attributes: { volume_ml: 150, intake_basis: 'direct_drinking_water' } })
  assert.equal(reported.accepted, true)
  const appended = h.effects.filter((effect) => effect.type === 'history_append')
  assert.equal(appended.length, 1)
  assert.deepEqual(Object.keys(appended[0].record).sort(), ['action_kind', 'duration_ms', 'intake_basis', 'reported_at', 'rule_ids', 'volume_ml'])
  assert.equal(Object.prototype.hasOwnProperty.call(appended[0].record, 'action_id'), false)
  assert.equal(h.state.hydration.by_basis.direct_drinking_water.known_ml, 150)

  h.send('HISTORY_DELETED', { scope: 'history' })
  assert.equal(h.state.actions.order.length, 0)
  assert.equal(h.state.hydration.by_basis.direct_drinking_water.reports, 0)
  assert.ok(h.effects.some((effect) => effect.type === 'history_clear' && effect.scope === 'history'))
  // 用一个新的事件重放已删除的行动：不得重建。
  const replay = h.send('ACTION_REPORTED', { action_id: 'a-2', action_kind: 'drink', attributes: { volume_ml: 150, intake_basis: 'direct_drinking_water' } })
  assert.equal(replay.accepted, true)
  assert.equal(replay.diagnostics[0].code, 'ACTION_DELETED_IGNORED')
  assert.equal(h.state.actions.order.length, 0)
  assert.equal(h.state.hydration.by_basis.direct_drinking_water.known_ml, 0)
  assert.equal(h.effects.filter((effect) => effect.type === 'history_append').length, 1)
})

test('HE37: deleting everything also clears settings and the ledger and enters pause', () => {
  const h = createHarness({ rules: [R01, R02] })
  h.work(5 * MIN)
  h.send('HISTORY_DELETED', { scope: 'all' })
  assert.equal(h.state.context.modes.pause, true)
  assert.equal(h.state.exposure.session_work_ms, 0)
  assert.equal(h.state.rules[R01].exposure_since_opportunity_ms, 0)
  for (const id of ALL_RULES) assert.equal(h.state.config.rules[id].enabled, false, `${id} disabled`)
  assert.deepEqual(h.state.ledger.occurrences, {})
  assert.equal(Object.keys(h.state.processed).length, 1, 'only the delete event itself stays in the processed set')
})

test('HE15: revoking history opt-in stops new storage effects but keeps what the user can still see and delete', () => {
  const h = createHarness({ rules: [R04] })
  h.send('CONSENT_CHANGED', { history_opt_in: true })
  h.send('ACTION_REPORTED', { action_id: 'a-3', action_kind: 'drink', attributes: {} })
  h.send('CONSENT_CHANGED', { history_opt_in: false })
  h.send('ACTION_REPORTED', { action_id: 'a-4', action_kind: 'drink', attributes: {} })
  assert.equal(h.effects.filter((effect) => effect.type === 'history_append').length, 1)
})
