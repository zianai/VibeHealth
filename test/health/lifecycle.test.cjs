'use strict'
// HE31–HE35、S10：候选生命周期、调度回执、推迟与跳过、多规则并存、行动去重。
// 调度回执在这里由测试装置冒充 Phase 04 发出；真正的合并、冷却、时机选择都不在本阶段。

const test = require('node:test')
const assert = require('node:assert/strict')
const { createHarness, R01, R02, R03S, R03L, R04 } = require('./helpers.cjs')

const MIN = 60 * 1000

test('HE31: evaluate has no side effects and never invents ids', () => {
  const h = createHarness({ rules: [R01, R02] })
  h.work(30 * MIN)
  const before = JSON.stringify(h.state)
  const a = h.evaluate().candidates.map((candidate) => candidate.id)
  const b = h.evaluate().candidates.map((candidate) => candidate.id)
  const c = h.evaluate().candidates.map((candidate) => candidate.id)
  assert.deepEqual(a, b)
  assert.deepEqual(b, c)
  assert.equal(JSON.stringify(h.state), before, 'evaluate must not touch the state')
  // 两人在 30 分钟处同时到达各自的第一个 episode。
  assert.deepEqual(a, [`${R01}/test-session-1/episode-1`, `${R02}/test-session-1/episode-1`].sort())
  assert.ok(a.every((id) => !/[?&#]/.test(id)), 'ids are plain stable strings')
})

test('HE31: disabling a rule cancels its candidate; re-enabling starts from zero', () => {
  const h = createHarness({ rules: [R01] })
  h.work(20 * MIN)
  assert.ok(h.candidate(R01))
  h.send('SETTINGS_CHANGED', { rules: { [R01]: { enabled: false } } })
  assert.equal(h.candidate(R01), null)
  assert.equal(h.state.rules[R01].status, 'cancelled')
  h.send('SETTINGS_CHANGED', { rules: { [R01]: { enabled: true } } })
  assert.equal(h.candidate(R01), null, 're-enabling does not bring the old episode back')
  assert.equal(h.state.rules[R01].exposure_since_opportunity_ms, 0)
  h.work(19 * MIN)
  assert.equal(h.candidate(R01), null)
  h.work(1 * MIN)
  assert.equal(h.candidate(R01).id, `${R01}/test-session-1/episode-2`)
})

test('HE32: receipts must follow the legal transitions and never complete anything on their own', () => {
  const h = createHarness({ rules: [R01] })
  h.work(20 * MIN)
  const snapshot = () => JSON.stringify(h.state)
  const iv = 'iv-1'
  let guard = snapshot()
  assert.equal(h.send('ACCEPTED', { intervention_id: iv }).accepted, false, 'accepted needs an offer first')
  assert.equal(h.send('TIMER_FINISHED', { intervention_id: iv, timer_id: 't' }).accepted, false)
  assert.equal(h.offer(R01, iv).accepted, true)
  guard = snapshot()
  assert.equal(h.send('TIMER_STARTED', { intervention_id: iv, timer_id: 't', duration_ms: 20000 }).accepted, false, 'a timer needs acceptance first')
  assert.equal(snapshot(), guard)
  assert.equal(h.send('ACCEPTED', { intervention_id: iv }).accepted, true)
  assert.equal(h.send('TIMER_FINISHED', { intervention_id: iv, timer_id: 't' }).accepted, false, 'the timer was never started')
  assert.equal(h.send('TIMER_STARTED', { intervention_id: iv, timer_id: 't', duration_ms: 20000 }).accepted, true)
  assert.equal(h.send('TIMER_FINISHED', { intervention_id: iv, timer_id: 'other' }).accepted, false, 'another timer id is rejected')
  assert.equal(h.send('TIMER_FINISHED', { intervention_id: iv, timer_id: 't' }).accepted, true)
  guard = snapshot()
  assert.equal(h.send('ACCEPTED', { intervention_id: iv }).accepted, false, 'accepted only follows offered')
  assert.equal(h.send('TIMER_STARTED', { intervention_id: iv, timer_id: 't2', duration_ms: 1000 }).accepted, false)
  assert.equal(snapshot(), guard)
  assert.equal(h.state.interventions[iv].status, 'timer_finished')
  assert.deepEqual(h.state.interventions[iv].trail.map((step) => step.status), ['offered', 'accepted', 'timer_running', 'timer_finished'])
  assert.equal(h.state.actions.order.length, 0)
  assert.equal(h.state.rules[R01].status, 'timer_finished')
  assert.equal(h.send('SKIPPED', { intervention_id: iv, scope: 'offer' }).accepted, true)
  guard = snapshot()
  assert.equal(h.send('SKIPPED', { intervention_id: iv, scope: 'offer' }).accepted, false, 'skipped is terminal')
  assert.equal(h.send('CANCELLED', { intervention_id: iv, reason: 'test' }).accepted, false)
  assert.equal(h.send('SNOOZED', { intervention_id: iv, duration_ms: 60000 }).accepted, false)
  assert.equal(snapshot(), guard)
})

test('HE32: an action receipt linked to an intervention confirms it; an unknown intervention is rejected', () => {
  const h = createHarness({ rules: [R01] })
  h.work(20 * MIN)
  h.offer(R01, 'iv-2')
  const bad = h.send('ACTION_REPORTED', { action_id: 'a-1', action_kind: 'look_away', attributes: { duration_ms: 20000, looked_far_confirmed: true }, intervention_id: 'iv-nope' })
  assert.equal(bad.accepted, false)
  assert.equal(bad.diagnostics[0].code, 'UNKNOWN_INTERVENTION')
  h.send('ACTION_REPORTED', { action_id: 'a-2', action_kind: 'look_away', attributes: { duration_ms: 20000, looked_far_confirmed: true }, intervention_id: 'iv-2' })
  assert.equal(h.state.interventions['iv-2'].status, 'confirmed')
  assert.equal(h.state.rules[R01].status, 'confirmed')
  assert.equal(h.state.rules[R01].last_confirmed_action_id, 'a-2')
})

test('S10 / HE33: snooze only moves the next display time; skip re-arranges without erasing the known exposure', () => {
  const h = createHarness({ rules: [R02] })
  h.work(30 * MIN)
  assert.equal(h.offer(R02, 'iv-r02').accepted, true)
  assert.equal(h.send('SNOOZED', { intervention_id: 'iv-r02', duration_ms: 300000 }).accepted, true)
  assert.equal(h.state.rules[R02].exposure_since_opportunity_ms, 30 * MIN, 'snooze leaves the estimate untouched')
  const waiting = h.candidate(R02)
  assert.ok(waiting)
  assert.equal(waiting.offer_eligible, false)
  assert.ok(waiting.suppress_reasons.includes('SNOOZED_NOT_BEFORE'))
  assert.equal(h.offer(R02, 'iv-r02-b').accepted, false, 'no re-offer before the snooze time')
  h.clock.advance(299999)
  assert.equal(h.candidate(R02).offer_eligible, false)
  h.clock.advance(1)
  const ready = h.candidate(R02)
  assert.equal(ready.offer_eligible, true, 'the same episode can be offered again once the snooze expires')
  assert.equal(ready.id, `${R02}/test-session-1/episode-1`, 'it is the same episode, not a new one')
  assert.equal(h.offer(R02, 'iv-r02-c').accepted, true)
  assert.equal(h.send('SKIPPED', { intervention_id: 'iv-r02-c', scope: 'offer' }).accepted, true)
  assert.equal(h.state.actions.order.length, 0, 'skip produces no behaviour')
  assert.equal(h.state.rules[R02].exposure_since_opportunity_ms, 30 * MIN, 'skip does not erase the known exposure')
  // 下一次邀请要靠新的、完整的合格工作预算。
  h.work(29 * MIN + 59999)
  assert.equal(h.candidate(R02), null)
  h.work(1)
  const next = h.candidate(R02)
  assert.ok(next)
  assert.equal(next.id, `${R02}/test-session-1/episode-2`)
  assert.equal(next.estimated_work_ms, 60 * MIN, 'the estimate keeps telling the truth: an hour of work, none of it reset')
})

test('HE33: "not today" holds re-invitations until the observation segment ends', () => {
  const h = createHarness({ rules: [R01] })
  h.work(20 * MIN)
  h.offer(R01, 'iv-today')
  h.send('SKIPPED', { intervention_id: 'iv-today', scope: 'today' })
  h.work(60 * MIN)
  assert.equal(h.candidate(R01), null, 'no new episode in the same segment')
  h.send('DEVICE_STATE_CHANGED', { device_state: 'LOCKED_OR_SUSPENDED' })
  h.send('DEVICE_STATE_CHANGED', { device_state: 'ACTIVE_ESTIMATE' })
  h.work(20 * MIN)
  assert.ok(h.candidate(R01), 'a new segment lifts the hold')
})

test('HE32: an expired offer is closed as unknown and leaves no queue behind', () => {
  const h = createHarness({ rules: [R01] })
  h.work(20 * MIN)
  h.offer(R01, 'iv-exp')
  assert.equal(h.send('EXPIRED', { intervention_id: 'iv-exp', reason: 'no_response' }).accepted, true)
  assert.equal(h.state.rules[R01].status, 'expired')
  assert.equal(h.state.actions.order.length, 0)
  assert.equal(h.candidate(R01), null)
  h.work(19 * MIN)
  assert.equal(h.candidate(R01), null, 'nothing is replayed; a full new interval is needed')
  h.work(1 * MIN)
  assert.ok(h.candidate(R01))
})

test('HE34: several rules can be due together and are tagged with merge families; merging itself is left to Phase 04', () => {
  const h = createHarness({ rules: [R01, R02, R03S, R03L, R04] })
  h.work(60 * MIN)
  const candidates = h.evaluate().candidates
  assert.deepEqual(candidates.map((candidate) => candidate.rule_id), [R01, R02, R03S, R04].sort())
  const family = Object.fromEntries(candidates.map((candidate) => [candidate.rule_id, candidate.merge_family]))
  assert.deepEqual(family, { [R01]: 'screen_break', [R03S]: 'screen_break', [R02]: 'movement_break', [R04]: 'hydration' })
  assert.equal(h.candidate(R03L), null)
  // 展示其中一条不影响其余候选，也不会把别的规则标成完成。
  assert.equal(h.offer(R02, 'iv-multi').accepted, true)
  assert.equal(h.candidate(R01).offer_eligible, true)
  assert.equal(h.state.rules[R01].status, 'due')
  assert.equal(h.state.rules[R03S].status, 'due')
  assert.equal(h.state.interventions['iv-multi'].candidate_ids.length, 1, 'Phase 02 does not merge candidates into one intervention')
})

test('HE34: the same episode cannot be offered twice under another intervention id', () => {
  const h = createHarness({ rules: [R01] })
  h.work(20 * MIN)
  assert.equal(h.offer(R01, 'iv-a').accepted, true)
  const second = h.offer(R01, 'iv-b')
  assert.equal(second.accepted, false)
  assert.equal(second.diagnostics[0].code, 'OFFER_NOT_ELIGIBLE')
  assert.match(second.diagnostics[0].message, /ALREADY_OFFERED/)
})

test('HE32 / HE34: one intervention may carry several candidates; each rule episode is tracked separately', () => {
  const h = createHarness({ rules: [R01, R02] })
  h.work(30 * MIN)
  const ids = [h.candidate(R01).id, h.candidate(R02).id]
  assert.equal(h.send('OFFERED', { intervention_id: 'iv-merged', candidate_ids: ids }).accepted, true)
  assert.equal(h.state.rules[R01].status, 'offered')
  assert.equal(h.state.rules[R02].status, 'offered')
  assert.deepEqual(h.state.interventions['iv-merged'].rule_ids, [R01, R02])
  // 用户只确认了远眺：R01 完成，R02 的 episode 不受影响，仍然是进行中的那一个。
  h.send('ACTION_REPORTED', { action_id: 'a-look', action_kind: 'look_away', attributes: { duration_ms: 20000, looked_far_confirmed: true }, intervention_id: 'iv-merged' })
  assert.equal(h.state.rules[R01].status, 'confirmed')
  assert.equal(h.state.rules[R02].status, 'offered', 'the movement episode was not confirmed by a look-away')
  assert.ok(h.candidate(R02))
  assert.equal(h.candidate(R01), null)
})

test('HE35: one action with several confirmed attributes updates each matching rule once and infers nothing else', () => {
  const config = {
    rules: { [R01]: { enabled: true }, [R02]: { enabled: true }, [R04]: { enabled: true } },
    applicability: { adult_general: true, movement_appropriate: true, fluid_restriction: false, reference_conditions_confirmed: true },
    sleep_plan: null, work_window: true,
  }
  const h = createHarness({ config })
  h.work(30 * MIN)
  // 一次 5 分钟的走动，用户同时确认了离屏。
  const result = h.send('ACTION_REPORTED', {
    action_id: 'a-walk-off', action_kind: 'walking',
    attributes: { duration_ms: 5 * MIN, offscreen_confirmed: true },
  })
  assert.equal(result.accepted, true)
  const record = h.state.actions.by_id['a-walk-off']
  assert.deepEqual(record.outcomes.map((outcome) => outcome.rule_id).sort(), [R01, R02].sort())
  assert.equal(record.outcomes.find((outcome) => outcome.rule_id === R02).goal_met, true)
  assert.equal(record.outcomes.find((outcome) => outcome.rule_id === R01).goal_met, null, 'walking off-screen is not a confirmed look-away')
  // 毫升数只属于「喝水」这一个行动：挂在走动上的体积不当作饮水报告，直接拒绝。
  const smuggled = h.send('ACTION_REPORTED', {
    action_id: 'a-smuggle', action_kind: 'walking', attributes: { duration_ms: 1000, volume_ml: 120, intake_basis: 'direct_drinking_water' },
  })
  assert.equal(smuggled.accepted, false)
  assert.equal(smuggled.diagnostics[0].code, 'ATTRIBUTE_NOT_APPLICABLE')
  assert.equal(h.state.hydration.by_basis.direct_drinking_water.known_ml, 0)
  h.send('ACTION_REPORTED', { action_id: 'a-drink', action_kind: 'drink', attributes: { volume_ml: 120, intake_basis: 'direct_drinking_water' } })
  h.send('ACTION_REPORTED', { action_id: 'a-drink', action_kind: 'drink', attributes: { volume_ml: 120, intake_basis: 'direct_drinking_water' } })
  assert.equal(h.state.hydration.by_basis.direct_drinking_water.known_ml, 120, 'the volume is counted once per action')
  assert.equal(h.state.actions.order.length, 2)
})
