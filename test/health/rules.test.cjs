'use strict'
// HE17–HE27、S02–S06、S11、S12：七条规则的行为语义。
// 所有行动都是用户自报（合成）；没有任何一条规则把计时结束或关闭提示当成行为完成。

const test = require('node:test')
const assert = require('node:assert/strict')
const { health, createHarness, releaseRegistry, R01, R02, R03S, R03L, R04, R05, R06 } = require('./helpers.cjs')

const MIN = 60 * 1000
const codes = (h) => h.rejected.map((item) => item.code)

function report(h, actionId, kind, attributes, extra = {}) {
  return h.send('ACTION_REPORTED', { action_id: actionId, action_kind: kind, attributes, ...extra })
}

function outcomeOf(h, ruleId) {
  const last = h.state.actions.order[h.state.actions.order.length - 1]
  return h.state.actions.by_id[last].outcomes.find((outcome) => outcome.rule_id === ruleId)
}

test('HE18: the interval is configurable and a custom value is a user preference', () => {
  const config = {
    rules: { [R01]: { enabled: true, overrides: { interval: 10 } } },
    applicability: { adult_general: true, movement_appropriate: true, fluid_restriction: false, reference_conditions_confirmed: true },
    sleep_plan: null, work_window: false,
  }
  const h = createHarness({ config })
  h.work(9 * MIN + 59999)
  assert.equal(h.candidate(R01), null)
  h.work(1)
  const candidate = h.candidate(R01)
  assert.ok(candidate)
  assert.equal(candidate.parameters.interval.origin, 'user_preference')
  assert.equal(candidate.parameters.interval.value, 10)
  assert.equal(candidate.parameters.goal_duration.origin, 'default')
  assert.deepEqual(candidate.display.user_preferences, { interval: { value: 10, unit: 'min' } })
  assert.equal(candidate.display.medical_numbers.interval, undefined, 'a user preference is not presented as a medical number')
  assert.equal(candidate.display.medical_numbers.goal_duration.value, 20)
})

test('HE18 / HE19: a custom value outside the product bounds is ignored, never clamped silently', () => {
  const config = {
    rules: { [R01]: { enabled: true, overrides: { interval: 5000 } } },
    applicability: { adult_general: true, movement_appropriate: true, fluid_restriction: false, reference_conditions_confirmed: true },
    sleep_plan: null, work_window: false,
  }
  const h = createHarness({ config })
  assert.ok(h.state.config_diagnostics.some((item) => item.code === 'SETTINGS_OVERRIDE_IGNORED'))
  assert.equal(h.state.config.rules[R01].overrides.interval, undefined)
  h.work(20 * MIN)
  assert.ok(h.candidate(R01), 'the default applies')
})

test('S02 / HE19 / HE32: a finished timer is not a look-away and skip is not a completion', () => {
  const h = createHarness({ rules: [R01] })
  h.work(20 * MIN)
  const iv = 'iv-eye-1'
  assert.equal(h.offer(R01, iv).accepted, true)
  assert.equal(h.send('ACCEPTED', { intervention_id: iv }).accepted, true)
  assert.equal(h.send('TIMER_STARTED', { intervention_id: iv, timer_id: 't-1', duration_ms: 20000 }).accepted, true)
  assert.equal(h.send('TIMER_FINISHED', { intervention_id: iv, timer_id: 't-1' }).accepted, true)
  assert.equal(h.state.interventions[iv].status, 'timer_finished')
  assert.equal(h.state.rules[R01].status, 'timer_finished')
  assert.equal(h.state.actions.order.length, 0, 'no action receipt is produced by a timer')
  assert.equal(h.state.rules[R01].last_confirmed_action_id, null)
  assert.deepEqual(h.effects, [])
  h.clock.advance(5000)
  assert.equal(h.send('SKIPPED', { intervention_id: iv, scope: 'offer' }).accepted, true)
  assert.equal(h.state.actions.order.length, 0, 'skip is not a completion either')
  assert.equal(h.state.rules[R01].status, 'skipped')
  assert.equal(h.state.rules[R01].exposure_since_opportunity_ms, 20 * MIN, 'skip does not erase the known exposure')
})

test('HE19: a look-away below the goal or without a duration never claims the goal was met', () => {
  const short = createHarness({ rules: [R01] })
  short.work(20 * MIN)
  report(short, 'a-short', 'look_away', { duration_ms: 10000, looked_far_confirmed: true })
  assert.deepEqual(outcomeOf(short, R01), { rule_id: R01, goal_met: false, opportunity_reset: false })
  assert.equal(short.candidate(R01).offer_eligible, true, 'the episode stays open')

  const unknown = createHarness({ rules: [R01] })
  unknown.work(20 * MIN)
  report(unknown, 'a-unknown', 'look_away', { looked_far_confirmed: true })
  assert.equal(outcomeOf(unknown, R01).goal_met, null, 'no duration: unknown, not failed and not met')
  assert.equal(outcomeOf(unknown, R01).opportunity_reset, false)

  const notFar = createHarness({ rules: [R01] })
  notFar.work(20 * MIN)
  report(notFar, 'a-near', 'look_away', { duration_ms: 20000, looked_far_confirmed: false })
  assert.equal(outcomeOf(notFar, R01).goal_met, false)
})

test('S03: a confirmed look-away satisfies R01 only; R02 stays due and no walking is recorded', () => {
  const h = createHarness({ rules: [R01, R02] })
  h.work(30 * MIN)
  assert.ok(h.candidate(R01))
  assert.ok(h.candidate(R02))
  const result = report(h, 'a-look', 'look_away', { duration_ms: 20000, looked_far_confirmed: true })
  assert.equal(result.accepted, true)
  assert.deepEqual(outcomeOf(h, R01), { rule_id: R01, goal_met: true, opportunity_reset: true })
  assert.equal(h.state.rules[R01].exposure_since_opportunity_ms, 0)
  assert.equal(h.state.rules[R01].status, 'confirmed')
  assert.ok(h.candidate(R02), 'R02 is still due')
  assert.equal(h.state.rules[R02].exposure_since_opportunity_ms, 30 * MIN)
  assert.equal(h.candidate(R01), null)
  assert.equal(h.state.actions.by_id['a-look'].outcomes.some((outcome) => outcome.rule_id === R02), false)
})

test('HE20: 29:59.999 is not due and 30:00 is due for the movement break', () => {
  const h = createHarness({ rules: [R02] })
  h.work(29 * MIN + 59999)
  assert.equal(h.candidate(R02), null)
  h.work(1)
  assert.ok(h.candidate(R02))
})

test('S04 / HE20: one minute of walking re-arranges the invitation but does not meet the five minute goal', () => {
  const h = createHarness({ rules: [R02] })
  h.work(30 * MIN)
  report(h, 'a-walk-1', 'walking', { duration_ms: 60000 })
  assert.deepEqual(outcomeOf(h, R02), { rule_id: R02, goal_met: false, opportunity_reset: true })
  assert.equal(h.state.rules[R02].exposure_since_opportunity_ms, 0)
  assert.equal(h.candidate(R02), null)
  assert.equal(h.state.actions.by_id['a-walk-1'].attributes.duration_ms, 60000, 'only the reported one minute is recorded')
  h.work(30 * MIN)
  report(h, 'a-walk-5', 'walking', { duration_ms: 5 * MIN })
  assert.equal(outcomeOf(h, R02).goal_met, true)
  assert.equal(outcomeOf(h, R02).opportunity_reset, true)
})

test('HE20 / HE21: standing or stretching is recorded as what it is; it is not walking', () => {
  const h = createHarness({ rules: [R02] })
  h.work(30 * MIN)
  report(h, 'a-stand', 'standing', { duration_ms: 10 * MIN })
  assert.deepEqual(outcomeOf(h, R02), { rule_id: R02, goal_met: false, opportunity_reset: false })
  assert.ok(h.candidate(R02), 'without an explicit alternative choice the invitation stays open')
  report(h, 'a-stretch', 'stretching', { duration_ms: 120000, alternative_chosen: true })
  assert.deepEqual(outcomeOf(h, R02), { rule_id: R02, goal_met: false, opportunity_reset: true })
  assert.equal(h.state.actions.by_id['a-stretch'].action_kind, 'stretching')
})

test('HE21: when standing or walking is not appropriate the engine never pushes it', () => {
  const config = {
    rules: { [R02]: { enabled: true, overrides: {} } },
    applicability: { adult_general: true, movement_appropriate: false, fluid_restriction: false, reference_conditions_confirmed: true },
    sleep_plan: null, work_window: false,
  }
  const h = createHarness({ config })
  h.work(30 * MIN)
  const candidate = h.candidate(R02)
  assert.ok(candidate, 'the rule is still due, so the user can see why')
  assert.equal(candidate.offer_eligible, false)
  assert.deepEqual(candidate.suppress_reasons, ['APPLICABILITY_UNCONFIRMED'])
  assert.deepEqual(candidate.applicability_unmet, ['movement_appropriate_or_user_selected_alternative'])
  assert.equal(h.offer(R02).accepted, false)
  // 用户显式选择一个适合自己的替代活动后，才恢复邀请。
  h.send('SETTINGS_CHANGED', { rules: { [R02]: { enabled: true, alternative_selected: true } } })
  assert.equal(h.candidate(R02).offer_eligible, true)
  // 用户随时可以关掉。
  h.send('SETTINGS_CHANGED', { rules: { [R02]: { enabled: false } } })
  assert.equal(h.candidate(R02), null)
})

test('HE21: an unknown appropriateness is treated as not confirmed', () => {
  const config = {
    rules: { [R02]: { enabled: true, overrides: {} } },
    applicability: { adult_general: true, movement_appropriate: null, fluid_restriction: false, reference_conditions_confirmed: true },
    sleep_plan: null, work_window: false,
  }
  const h = createHarness({ config })
  h.work(30 * MIN)
  assert.equal(h.candidate(R02).offer_eligible, false)
  assert.ok(h.candidate(R02).suppress_reasons.includes('APPLICABILITY_UNCONFIRMED'))
})

test('S05 / HE22: a confirmed five minute off-screen break satisfies the short break, re-segments the long one, and confirms neither a look-away nor a walk', () => {
  const h = createHarness({ rules: [R01, R02, R03S, R03L] })
  h.work(120 * MIN)
  for (const id of [R01, R02, R03S, R03L]) assert.ok(h.candidate(id), `${id} due after two hours`)
  report(h, 'a-off-5', 'offscreen_break', { duration_ms: 5 * MIN, offscreen_confirmed: true })
  assert.deepEqual(outcomeOf(h, R03S), { rule_id: R03S, goal_met: true, opportunity_reset: true })
  assert.deepEqual(outcomeOf(h, R03L), { rule_id: R03L, goal_met: null, opportunity_reset: true })
  assert.deepEqual(outcomeOf(h, R01), { rule_id: R01, goal_met: null, opportunity_reset: true })
  assert.equal(h.candidate(R03S), null)
  assert.equal(h.candidate(R03L), null)
  assert.equal(h.candidate(R01), null)
  assert.ok(h.candidate(R02), 'walking was not confirmed, so R02 stays due')
  assert.equal(h.state.rules[R02].exposure_since_opportunity_ms, 120 * MIN)
})

test('HE22: the 60 and 120 minute conditions are independent; leaving the keyboard alone is not off-screen', () => {
  const h = createHarness({ rules: [R03S, R03L] })
  h.work(59 * MIN + 59999)
  assert.equal(h.candidate(R03S), null)
  assert.equal(h.candidate(R03L), null)
  h.work(1)
  assert.ok(h.candidate(R03S))
  assert.equal(h.candidate(R03L), null, 'the long break is not due at 60 minutes')
  h.work(60 * MIN)
  assert.ok(h.candidate(R03L))
  // 不带 offscreen_confirmed 的 offscreen_break，或只有无输入，都不算离屏。
  report(h, 'a-unconfirmed', 'offscreen_break', { duration_ms: 5 * MIN })
  assert.equal(outcomeOf(h, R03S), undefined)
  assert.ok(h.candidate(R03S))
})

test('S06 / HE23 / HE35: an extended eye rest with the off-screen attribute covers the short break, confirms nothing else, and is counted once', () => {
  const h = createHarness({ rules: [R01, R02, R03S, R03L] })
  h.work(120 * MIN)
  const first = report(h, 'a-rest', 'extended_eye_rest', { duration_ms: 15 * MIN, eye_rest_confirmed: true, offscreen_confirmed: true })
  assert.equal(first.accepted, true)
  assert.deepEqual(outcomeOf(h, R03L), { rule_id: R03L, goal_met: true, opportunity_reset: true })
  assert.deepEqual(outcomeOf(h, R03S), { rule_id: R03S, goal_met: true, opportunity_reset: true })
  assert.equal(outcomeOf(h, R01).goal_met, null, 'a long rest does not prove the user looked into the distance')
  assert.equal(outcomeOf(h, R02), undefined, 'nor that the user walked')
  const exposureR02 = h.state.rules[R02].exposure_since_opportunity_ms
  assert.equal(h.state.actions.order.length, 1)
  // 同一个 action_id 再报一次（换一个事件 id）：不重复统计。
  const replay = report(h, 'a-rest', 'extended_eye_rest', { duration_ms: 15 * MIN, eye_rest_confirmed: true, offscreen_confirmed: true })
  assert.equal(replay.accepted, true)
  assert.equal(replay.diagnostics[0].code, 'ACTION_DUPLICATE_IGNORED')
  assert.equal(h.state.actions.order.length, 1)
  assert.equal(h.state.rules[R02].exposure_since_opportunity_ms, exposureR02)
  // 同一个 action_id 但内容不同：冲突，拒绝。
  const conflict = report(h, 'a-rest', 'extended_eye_rest', { duration_ms: 16 * MIN, eye_rest_confirmed: true, offscreen_confirmed: true })
  assert.equal(conflict.accepted, false)
  assert.equal(conflict.diagnostics[0].code, 'ACTION_ID_CONFLICT')
})

test('HE23: fifteen minutes of eye rest without the off-screen attribute does not satisfy the short off-screen break', () => {
  const h = createHarness({ rules: [R03S, R03L] })
  h.work(120 * MIN)
  report(h, 'a-rest-only', 'extended_eye_rest', { duration_ms: 15 * MIN, eye_rest_confirmed: true })
  assert.equal(outcomeOf(h, R03L).goal_met, true)
  assert.equal(outcomeOf(h, R03S), undefined, 'the off-screen attribute was not confirmed')
  assert.ok(h.candidate(R03S))
})

test('HE22: fifteen minutes off-screen without a confirmed eye rest re-segments but does not claim the long rest goal', () => {
  const h = createHarness({ rules: [R03L] })
  h.work(120 * MIN)
  report(h, 'a-off-15', 'offscreen_break', { duration_ms: 15 * MIN, offscreen_confirmed: true })
  assert.deepEqual(outcomeOf(h, R03L), { rule_id: R03L, goal_met: null, opportunity_reset: true })
})

test('S11 / HE24 / HE25: the hydration check is a rhythm check inside the work window, never a dehydration judgement', () => {
  const config = {
    rules: { [R04]: { enabled: true, overrides: {} } },
    applicability: { adult_general: true, movement_appropriate: true, fluid_restriction: false, reference_conditions_confirmed: true },
    sleep_plan: null, work_window: true,
  }
  const h = createHarness({ config })
  // 工作窗口之外的时间不累计。
  h.work(60 * MIN, { workWindow: false })
  assert.equal(h.candidate(R04), null)
  assert.equal(h.state.rules[R04].exposure_since_opportunity_ms, 0)
  h.work(59 * MIN + 59999, { workWindow: true })
  assert.equal(h.candidate(R04), null)
  h.work(1, { workWindow: true })
  const candidate = h.candidate(R04)
  assert.ok(candidate)
  assert.equal(candidate.reason_code, 'HYDRATION_CHECK_DUE')
  assert.equal(candidate.estimated_work_ms, 60 * MIN)
  assert.equal(candidate.merge_family, 'hydration')
  assert.ok(!JSON.stringify(candidate).includes('dehydrat'), 'the candidate carries no hydration-state claim')
  assert.equal(h.state.hydration.by_basis.direct_drinking_water.reports, 0)

  assert.equal(h.offer(R04, 'iv-water-1').accepted, true)
  // 自报饮水，没有体积：邀请重排，体积未知，不添加任何毫升数。
  report(h, 'a-drink', 'drink', { volume_ml: null })
  assert.deepEqual(outcomeOf(h, R04), { rule_id: R04, goal_met: true, opportunity_reset: true })
  assert.equal(h.state.hydration.by_basis.direct_drinking_water.reports, 0)
  assert.equal(h.state.hydration.basis_unknown.reports, 1)
  assert.equal(health.hydrationSummary(h.state).status, 'incomplete')
  assert.equal(health.hydrationSummary(h.state).direct_drinking_water_known_ml, null)
  assert.equal(h.candidate(R04), null)
  // 重复 action_id：不新增。
  report(h, 'a-drink', 'drink', { volume_ml: null })
  assert.equal(h.state.hydration.basis_unknown.reports, 1)
  assert.equal(h.state.actions.order.length, 1)
})

test('HE25: dismissing the hydration prompt produces no drink and no volume', () => {
  const config = {
    rules: { [R04]: { enabled: true, overrides: {} } },
    applicability: { adult_general: true, movement_appropriate: true, fluid_restriction: false, reference_conditions_confirmed: true },
    sleep_plan: null, work_window: true,
  }
  const h = createHarness({ config })
  h.work(60 * MIN)
  h.offer(R04, 'iv-water-2')
  h.send('DISMISSED', { intervention_id: 'iv-water-2', scope: 'offer' })
  assert.equal(h.state.actions.order.length, 0)
  assert.equal(health.hydrationSummary(h.state).status, 'no_reports')
  assert.equal(health.hydrationSummary(h.state).direct_drinking_water_known_ml, null)
  assert.equal(health.hydrationSummary(h.state).deficit_ml, undefined)
  // 被动关闭之后，要再攒满一个完整间隔才会再次邀请。
  h.work(59 * MIN)
  assert.equal(h.candidate(R04), null)
  h.work(1 * MIN)
  assert.ok(h.candidate(R04))
})

test('HE24: the hydration check needs an explicit opt-in and a confirmed fluid restriction status', () => {
  const config = {
    rules: { [R04]: { enabled: false, overrides: {} } },
    applicability: { adult_general: true, movement_appropriate: true, fluid_restriction: false, reference_conditions_confirmed: true },
    sleep_plan: null, work_window: true,
  }
  const h = createHarness({ config })
  h.work(120 * MIN)
  assert.equal(h.candidate(R04), null, 'not opted in: never due')
  h.send('SETTINGS_CHANGED', { rules: { [R04]: { enabled: true } } })
  h.work(60 * MIN)
  assert.ok(h.candidate(R04))
  h.send('SETTINGS_CHANGED', { applicability: { fluid_restriction: null } })
  const unknown = h.candidate(R04)
  assert.equal(unknown.offer_eligible, false)
  assert.ok(unknown.suppress_reasons.includes('APPLICABILITY_UNCONFIRMED'))
  h.send('SETTINGS_CHANGED', { applicability: { fluid_restriction: true } })
  const restricted = h.candidate(R04)
  assert.deepEqual(restricted.suppress_reasons, ['SAFETY_FLUID_RESTRICTION'], 'a fluid restriction outranks everything else')
})

test('HE24: a reported volume is the user\'s own number and is counted once per action', () => {
  const config = {
    rules: { [R04]: { enabled: true, overrides: {} } },
    applicability: { adult_general: true, movement_appropriate: true, fluid_restriction: false, reference_conditions_confirmed: true },
    sleep_plan: null, work_window: true,
  }
  const h = createHarness({ config })
  report(h, 'a-vol', 'drink', { volume_ml: 180, intake_basis: 'direct_drinking_water' })
  assert.equal(h.state.hydration.by_basis.direct_drinking_water.known_ml, 180, 'not rounded to a cup, not topped up to a target')
  assert.equal(health.hydrationSummary(h.state).status, 'complete')
  report(h, 'a-vol-2', 'drink', { volume_ml: 100 })
  assert.equal(h.state.hydration.basis_unknown.reports, 1, 'a volume without a stated basis is kept apart, not folded into the guideline basis')
  assert.equal(health.hydrationSummary(h.state).status, 'incomplete')
})

test('HE26 / HE27 / S12: the drinking reference is optional information, never a prompt, and disappears under a fluid restriction', () => {
  const h = createHarness({ rules: [R05] })
  let reference = h.evaluate().reference
  assert.equal(reference.visible, true)
  assert.deepEqual(reference.reference_ml, [1500, 1700])
  assert.equal(reference.intake_basis, 'direct_drinking_water')
  assert.equal(reference.deficit_ml, null, 'no deficit is ever computed')
  assert.equal(h.evaluate().candidates.length, 0, 'the reference is not a reminder')
  assert.equal(h.state.config.rules[R05].overrides.optional_direct_water_reference, undefined, 'no default target')

  h.send('SETTINGS_CHANGED', { applicability: { fluid_restriction: true } })
  reference = h.evaluate().reference
  assert.equal(reference.visible, false)
  assert.equal(reference.reference_ml, null)
  assert.deepEqual(reference.suppress_reasons, ['SAFETY_FLUID_RESTRICTION'])

  h.send('SETTINGS_CHANGED', { applicability: { fluid_restriction: null } })
  assert.equal(h.evaluate().reference.visible, false, 'an unknown restriction status never shows a generic target')
  h.send('SETTINGS_CHANGED', { applicability: { fluid_restriction: false, reference_conditions_confirmed: false } })
  assert.equal(h.evaluate().reference.visible, false, 'the reference conditions must be confirmed by the user')
  h.send('SETTINGS_CHANGED', { rules: { [R04]: { enabled: true }, [R05]: { enabled: true } }, applicability: { fluid_restriction: true } })
  h.work(60 * MIN, { workWindow: true })
  const candidates = h.evaluate().candidates.filter((candidate) => candidate.rule_id === R04 || candidate.rule_id === R05)
  assert.equal(candidates.length, 1)
  assert.deepEqual(candidates[0].suppress_reasons, ['SAFETY_FLUID_RESTRICTION'], 'the generic reminder is not offered either')
  assert.equal(h.state.config.applicability.adult_general, true)
  assert.ok(!JSON.stringify(h.state.config).includes('diagnosis'), 'no diagnosis is collected anywhere')
})

test('HE26: in release mode without approval the reference shows no numbers', () => {
  const config = {
    rules: { [R05]: { enabled: true, overrides: {} } },
    applicability: { adult_general: true, movement_appropriate: true, fluid_restriction: false, reference_conditions_confirmed: true },
    sleep_plan: null, work_window: false,
  }
  const h = createHarness({ config, registry: releaseRegistry() })
  const reference = h.evaluate().reference
  assert.equal(reference.visible, false)
  assert.equal(reference.reference_ml, null)
  assert.ok(reference.suppress_reasons.includes('CLINICAL_REVIEW_PENDING'))
})

test('R06: reporting wind-down preparation only disposes of tonight\'s occurrence and infers no sleep', () => {
  const config = {
    rules: { [R06]: { enabled: true, overrides: {} } },
    applicability: { adult_general: true, movement_appropriate: true, fluid_restriction: false, reference_conditions_confirmed: true },
    sleep_plan: { plan_id: 'plan-1', local_time: '01:30', zone: 'Synthetic/Fixed' }, work_window: false,
  }
  const h = createHarness({ config })
  // 初始墙钟 01:00Z；计划入睡 01:30，窗口 [01:00, 01:30)。
  assert.ok(h.candidate(R06))
  report(h, 'a-wind', 'wind_down_preparation')
  assert.equal(h.candidate(R06), null)
  assert.equal(h.state.ledger.occurrences['plan-1@2026-12-04'].disposed, 'confirmed')
  assert.equal(h.state.exposure.actual_sleep_ms, null)
  assert.equal(codes(h).length, 0)
})
