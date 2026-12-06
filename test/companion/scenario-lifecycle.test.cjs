'use strict'
// AS25–AS39：预算与冷却、推迟、过期、计时失效、手动打开、行为确认、文案、偏好与隐私。
// 全部用假端口与虚拟时间，没有真实等待。

const test = require('node:test')
const assert = require('node:assert/strict')
const {
  MIN, R01, R02, R03S, R03L, R04, R06, candidate, createRig, createFakeHealthPort, createFakeModel, companion,
} = require('./helpers.cjs')

// 到期时间相隔数小时的候选：不会互相合并
const far = (rule, due) => candidate(rule, { due })
const inSession = (session, items) => items.map((item) => ({ ...item, id: item.id.replace('/s1/', `/${session}/`) }))
const pick = (object, keys) => Object.fromEntries(keys.map((key) => [key, object[key]]))
const explicit = (id, key, value, extra = {}) => ({ id, key, value, source: 'explicit', status: 'confirmed', created_at_ms: 0, ...extra })

test('[AS25] rolling budget: three automatic offers per 60 minutes; a session change in the same process does not reset it', () => {
  const list = [far(R01, 0), far(R03L, 7200000), far(R03S, 14400000), far(R02, 21600000), far(R04, 28800000)]
  const rig = createRig({ candidates: list })
  const shown = []
  for (const at of [0, 600000, 1200000]) {
    rig.clock.setMono(at)
    rig.controller.reconcile()
    assert.ok(rig.state().offer, `offer expected at ${at}`)
    shown.push(rig.state().offer.primary_candidate_id)
    rig.controller.handleUserAction({ type: 'skip', token: rig.token() })
  }
  assert.deepEqual(shown, [far(R03L, 7200000).id, far(R03S, 14400000).id, far(R02, 21600000).id], 'priority order, one at a time')
  // 第四次：窗口内已有三次
  rig.clock.setMono(1800000)
  rig.controller.reconcile()
  assert.equal(rig.state().offer, null)
  assert.equal(rig.presenter.log.reserved.length, 3)
  assert.deepEqual(rig.state().budget.auto_acks, [0, 600000, 1200000])
  assert.ok(rig.diagCodes().includes('BUDGET_EXHAUSTED'))

  // 同进程换观测段：预算不清零
  rig.clock.setMono(2000000)
  rig.healthPort.set({ session_id: 's2', candidates: inSession('s2', list) })
  rig.controller.reconcile()
  assert.equal(rig.presenter.log.reserved.length, 3, 'still suppressed after the session change')
  assert.deepEqual(rig.state().budget.auto_acks, [0, 600000, 1200000])
  assert.ok(rig.diagCodes().includes('BUDGET_EXHAUSTED'))

  // t=3600000：第一次展示滑出窗口，重新判断
  rig.clock.setMono(3600000)
  rig.controller.reconcile()
  assert.equal(rig.presenter.log.reserved.length, 4)
  assert.equal(rig.state().offer.primary_candidate_id, inSession('s2', [far(R03L, 7200000)])[0].id)
  assert.deepEqual(rig.state().budget.auto_acks, [600000, 1200000, 3600000])
})

test('[AS26] cooldown after a closed offer: suppressed at 399999, evaluable at 400000; a restart gets a 5-minute cooldown and no replay', () => {
  const rig = createRig({ candidates: [far(R02, 0), far(R01, 7200000)] })
  rig.controller.reconcile()
  rig.clock.setMono(100000)
  rig.controller.handleUserAction({ type: 'skip', token: rig.token() })
  assert.equal(rig.state().budget.cooldown_until_ms, 400000)
  rig.clock.setMono(399999)
  rig.controller.reconcile()
  assert.equal(rig.presenter.log.reserved.length, 1)
  assert.ok(rig.diagCodes().includes('COOLDOWN'))
  rig.clock.setMono(400000)
  rig.controller.reconcile()
  assert.equal(rig.presenter.log.reserved.length, 2)
  assert.equal(rig.state().offer.primary_candidate_id, far(R01, 7200000).id)

  // 重启：新实例从头开始，启动冷却 5 分钟，没有任何重放
  const restarted = createRig({ candidates: [far(R02, 0)], policyOverrides: { startup_cooldown_ms: 300000 } })
  restarted.controller.reconcile()
  assert.equal(restarted.presenter.log.reserved.length, 0)
  restarted.clock.setMono(299999)
  restarted.controller.reconcile()
  assert.equal(restarted.presenter.log.reserved.length, 0)
  assert.ok(restarted.diagCodes().includes('STARTUP_COOLDOWN'))
  restarted.clock.setMono(300000)
  restarted.controller.reconcile()
  assert.equal(restarted.presenter.log.reserved.length, 1)
  assert.deepEqual(restarted.kinds(), ['OFFERED'])
  assert.deepEqual(restarted.state().last_closed, null)
})

test('[AS27] limited snooze: nothing before it expires, at most one automatic retry, exposure is never reset', async () => {
  const rig = createRig({ candidates: [far(R02, 0)] })
  rig.controller.reconcile()
  assert.equal(rig.controller.handleUserAction({ type: 'snooze', token: rig.token() }).ok, true)
  assert.deepEqual(rig.kinds(), ['OFFERED', 'SNOOZED'])
  assert.equal(rig.receipts('SNOOZED')[0].payload.duration_ms, 300000)
  assert.equal(rig.view().state, 'ACK')
  assert.equal(rig.view().text, '好，等你方便。')
  assert.equal(rig.view().resume_at_ms, 300000)
  await rig.advance(299999)
  rig.controller.reconcile()
  assert.equal(rig.presenter.log.reserved.length, 1)
  assert.ok(rig.diagCodes().includes('SNOOZE_NOT_BEFORE'))
  await rig.advance(1)
  rig.controller.reconcile()
  assert.equal(rig.presenter.log.reserved.length, 2, 'one automatic retry when the snooze expires')
  assert.deepEqual(rig.kinds(), ['OFFERED', 'SNOOZED', 'OFFERED'])
  // 第二次推迟：之后不再自动打扰这一集
  rig.controller.handleUserAction({ type: 'snooze', token: rig.token() })
  await rig.advance(300000)
  rig.controller.reconcile()
  assert.equal(rig.presenter.log.reserved.length, 2)
  assert.ok(rig.diagCodes().includes('SNOOZE_RETRIES_EXHAUSTED'))
  // 推迟只改下一次展示的时机：没有重置暴露预算的事件，也没有行为回执
  assert.deepEqual([...new Set(rig.kinds())].sort(), ['OFFERED', 'SNOOZED'])
  assert.equal(rig.kinds('ACTION_REPORTED').length, 0)

  // 用户自定推迟时长：边界内可用，边界外拒绝
  const custom = createRig({ candidates: [far(R02, 0)] })
  custom.controller.reconcile()
  assert.equal(custom.controller.handleUserAction({ type: 'snooze', token: custom.token(), duration_ms: 59999 }).error.code, 'SNOOZE_OUT_OF_BOUNDS')
  assert.equal(custom.controller.handleUserAction({ type: 'snooze', token: custom.token(), duration_ms: 3600001 }).error.code, 'SNOOZE_OUT_OF_BOUNDS')
  assert.equal(custom.controller.handleUserAction({ type: 'snooze', token: custom.token(), duration_ms: 60000 }).ok, true)
  assert.equal(custom.receipts('SNOOZED')[0].payload.duration_ms, 60000)
  // 推迟之后立即重试对不上令牌：丢弃
  assert.equal(custom.controller.handleUserAction({ type: 'snooze', token: 'nope' }).error.code, 'NO_ACTIVE_OFFER')
  // 「今天不再」：跳过今天
  const today = createRig({ candidates: [far(R02, 0)] })
  today.controller.reconcile()
  today.controller.handleUserAction({ type: 'skip', token: today.token(), scope: 'today' })
  assert.equal(today.receipts('SKIPPED')[0].payload.scope, 'today')
})

test('[AS28] skipped or expired episodes are never surfaced again and never count as completion', async () => {
  const skipped = createRig({ candidates: [far(R02, 0)] })
  skipped.controller.reconcile()
  skipped.controller.handleUserAction({ type: 'skip', token: skipped.token() })
  for (const at of [600000, 3600000, 7200000]) {
    skipped.clock.setMono(at)
    skipped.controller.reconcile()
  }
  assert.equal(skipped.presenter.log.reserved.length, 1)
  assert.equal(skipped.state().ledger[far(R02, 0).id].closed, 'skipped')
  assert.deepEqual(skipped.kinds(), ['OFFERED', 'SKIPPED'])

  // 无回应过期：TTL 45000
  const expired = createRig({ candidates: [far(R02, 0)] })
  expired.controller.reconcile()
  await expired.advance(44999)
  assert.equal(expired.state().offer.status, 'VISIBLE')
  await expired.advance(1)
  assert.equal(expired.state().status, 'EXPIRED')
  assert.deepEqual(expired.kinds(), ['OFFERED', 'EXPIRED'])
  assert.equal(expired.receipts('EXPIRED')[0].payload.reason, 'no_response')
  assert.equal(expired.presenter.visibleTokens().length, 0)
  await expired.advance(3600000)
  expired.controller.reconcile()
  assert.equal(expired.presenter.log.reserved.length, 1, 'not resurfaced')

  // 关闭同理
  const dismissed = createRig({ candidates: [far(R02, 0)] })
  dismissed.controller.reconcile()
  dismissed.controller.handleUserAction({ type: 'dismiss', token: dismissed.token() })
  assert.deepEqual(dismissed.kinds(), ['OFFERED', 'DISMISSED'])
  assert.equal(dismissed.receipts('DISMISSED')[0].payload.scope, 'offer')
  assert.equal(dismissed.view().state, 'EMPTY', 'dismissal gets no cheerful reply')
  dismissed.clock.setMono(3600000)
  dismissed.controller.reconcile()
  assert.equal(dismissed.presenter.log.reserved.length, 1)

  for (const rig of [skipped, expired, dismissed]) {
    assert.equal(rig.kinds('ACTION_REPORTED').length, 0, 'never a completion receipt')
    assert.equal(rig.kinds('WORK_INTERVAL').length, 0, 'exposure is untouched')
  }
})

test('[AS29] sleep gaps, clock rollback and session changes cancel a running timer; a time jump never produces completion', async () => {
  const start = () => {
    const rig = createRig({ candidates: [far(R02, 0)] })
    rig.controller.reconcile()
    const token = rig.token()
    assert.equal(rig.controller.handleUserAction({ type: 'accept', token }).ok, true)
    assert.equal(rig.controller.handleUserAction({ type: 'start_timer', token, duration_ms: 300000 }).ok, true)
    return { rig, token }
  }
  // 休眠缺口：时间跳过了计时终点，而计时器没有按时触发
  const slept = start()
  await slept.rig.jump(310000)
  assert.equal(slept.rig.state().offer.status, 'TIMER_RUNNING')
  slept.rig.timers.fire()
  await slept.rig.flush()
  assert.deepEqual(slept.rig.kinds(), ['OFFERED', 'ACCEPTED', 'TIMER_STARTED', 'CANCELLED'])
  assert.equal(slept.rig.receipts('CANCELLED')[0].payload.reason, 'timer_invalidated')
  assert.equal(slept.rig.state().timer, null)
  assert.equal(slept.rig.presenter.isVisible(slept.token), false)
  assert.equal(slept.rig.timers.count(), 0)
  // 晚到的任何回执都不再产生 TIMER_FINISHED
  slept.rig.controller.presenterAck({ token: slept.token, shown: true })
  slept.rig.controller.handleUserAction({ type: 'cancel_timer', token: slept.token })
  await slept.rig.advance(600000)
  assert.equal(slept.rig.kinds('TIMER_FINISHED').length, 0)

  // 墙钟回拨
  const rolled = start()
  rolled.rig.contextPort.set({ clock_valid: false })
  rolled.rig.controller.reconcile()
  assert.deepEqual(rolled.rig.kinds(), ['OFFERED', 'ACCEPTED', 'TIMER_STARTED', 'CANCELLED'])
  assert.equal(rolled.rig.state().timer, null)

  // 采样缺口
  const gapped = start()
  gapped.rig.contextPort.set({ gap_count: 1 })
  gapped.rig.controller.reconcile()
  assert.deepEqual(gapped.rig.kinds(), ['OFFERED', 'ACCEPTED', 'TIMER_STARTED', 'CANCELLED'])

  // 换观测段：旧会话的任何回执都不能再发
  const switched = start()
  switched.rig.healthPort.set({ session_id: 's2', candidates: inSession('s2', [far(R02, 0)]) })
  switched.rig.controller.reconcile()
  // 旧会话的介入没有任何收尾回执；新会话里是一条全新的介入
  assert.deepEqual(switched.rig.kinds(), ['OFFERED', 'ACCEPTED', 'TIMER_STARTED', 'OFFERED'])
  assert.equal(switched.rig.state().timer, null)
  assert.equal(switched.rig.state().offer.candidate_ids[0], inSession('s2', [far(R02, 0)])[0].id)
  assert.equal(switched.rig.kinds('TIMER_FINISHED').length, 0)

  // 正常到点才发出 TIMER_FINISHED
  const normal = start()
  await normal.rig.advance(299999)
  assert.equal(normal.rig.state().offer.status, 'TIMER_RUNNING')
  await normal.rig.advance(1)
  assert.deepEqual(normal.rig.kinds(), ['OFFERED', 'ACCEPTED', 'TIMER_STARTED', 'TIMER_FINISHED'])
  for (const item of [slept, rolled, gapped, switched, normal]) {
    assert.equal(item.rig.kinds('ACTION_REPORTED').length, 0, 'a finished timer is not a completed action')
  }
})

test('[AS30] a user-initiated manual open with no candidate shows a generic invite: no OFFERED, no fabricated candidate, no budget use', () => {
  const model = createFakeModel({ mode: 'first' })
  const rig = createRig({ candidates: [], model, policyOverrides: { model_enabled: true } })
  assert.deepEqual(rig.controller.handleUserAction({ type: 'manual_open' }), { ok: true, reserved: false, generic: true })
  assert.equal(rig.view().state, 'MANUAL')
  assert.equal(rig.view().template_id, 'MANUAL_GENERIC')
  assert.equal(rig.view().text, '要不要休息一下？')
  assert.deepEqual(rig.kinds(), [])
  assert.deepEqual(rig.healthPort.readSnapshot().candidates, [])
  assert.equal(rig.state().budget.auto_acks.length, 0)
  assert.equal(rig.state().counters.automatic_visible, 0)
  assert.equal(model.calls().length, 0, 'a manual open never consults the model')

  // 手动打开不受自动预算与冷却限制，但受硬门闩约束
  const cooling = createRig({ candidates: [], policyOverrides: { startup_cooldown_ms: 300000 } })
  cooling.controller.reconcile()
  assert.equal(cooling.presenter.log.reserved.length, 0)
  assert.equal(cooling.controller.handleUserAction({ type: 'manual_open' }).ok, true)
  assert.equal(cooling.view().state, 'MANUAL')
  const paused = createRig({ candidates: [] })
  paused.contextPort.set({ modes: { pause: true } })
  const refused = paused.controller.handleUserAction({ type: 'manual_open' })
  assert.equal(refused.ok, false)
  assert.equal(refused.error.code, 'MANUAL_REFUSED')
  assert.deepEqual(refused.error.reasons, ['PAUSED'])
  assert.equal(paused.view().state, 'EMPTY')
  // 全部规则关闭：连通用邀请也不发
  const disabled = createRig({ candidates: [], health: createFakeHealthPort({ candidates: [], enabled_rules: [] }) })
  assert.equal(disabled.controller.handleUserAction({ type: 'manual_open' }).error.reasons[0], 'ALL_RULES_DISABLED')
  cooling.controller.handleUserAction({ type: 'manual_close' })
  assert.equal(cooling.view().state, 'EMPTY')

  // 有合适的候选：走同一条预留 → 可见确认 → OFFERED，但不计入自动预算
  const withCandidate = createRig({ candidates: [far(R02, 0)], policyOverrides: { startup_cooldown_ms: 300000 } })
  assert.deepEqual(withCandidate.controller.handleUserAction({ type: 'manual_open' }), { ok: true, reserved: true, status: 'VISIBLE' })
  assert.equal(withCandidate.view().kind, 'manual')
  assert.deepEqual(withCandidate.kinds(), ['OFFERED'])
  assert.equal(withCandidate.state().budget.auto_acks.length, 0)
  assert.equal(withCandidate.state().counters.manual_visible, 1)
  // 手动打开三次也不消耗自动预算
  for (let i = 0; i < 2; i += 1) {
    withCandidate.controller.handleUserAction({ type: 'skip', token: withCandidate.token() })
    withCandidate.clock.setMono(300000 * (i + 1))
    withCandidate.healthPort.set({ candidates: [far(R01, 0)] })
    withCandidate.controller.handleUserAction({ type: 'manual_open' })
  }
  assert.equal(withCandidate.state().budget.auto_acks.length, 0)
  assert.equal(withCandidate.state().counters.manual_visible, 3)
})

test('[AS31] accepting and finishing a timer is not an action: zero ACTION_REPORTED, zero automatic completion', async () => {
  const rig = createRig({ candidates: [far(R02, 0)] })
  rig.controller.reconcile()
  const token = rig.token()
  assert.equal(rig.controller.handleUserAction({ type: 'accept', token }).ok, true)
  assert.equal(rig.view().status, 'ACCEPTED')
  assert.deepEqual(rig.view().timer_options_ms, [60000, 120000, 300000])
  rig.controller.handleUserAction({ type: 'start_timer', token, duration_ms: 300000 })
  assert.equal(rig.view().timer !== null, true)
  // 计时进行中不能推迟（上游不接受这个转换）
  assert.equal(rig.controller.handleUserAction({ type: 'snooze', token }).ok, false)
  await rig.advance(300000)
  assert.equal(rig.view().status, 'TIMER_FINISHED')
  assert.equal(rig.view().template_id, 'TIMER_DONE')
  assert.equal(rig.view().text, '计时结束。如果你愿意，可以确认刚才做了什么。')
  assert.deepEqual(rig.kinds(), ['OFFERED', 'ACCEPTED', 'TIMER_STARTED', 'TIMER_FINISHED'])
  // 确认表只是邀请用户自己填：没有任何属性被自动填上
  assert.equal(rig.view().report_sheet.action_kind, 'walking')
  assert.deepEqual(rig.view().report_sheet.attributes, ['duration_ms', 'offscreen_confirmed', 'alternative_chosen'])
  // 计时结束后不回应：不算完成，按无回应取消
  await rig.advance(45000)
  assert.deepEqual(rig.kinds(), ['OFFERED', 'ACCEPTED', 'TIMER_STARTED', 'TIMER_FINISHED', 'CANCELLED'])
  assert.equal(rig.receipts('CANCELLED')[0].payload.reason, 'no_response')

  // 只有已批准 / 用户自设的时长才能成为计时
  const picky = createRig({ candidates: [far(R02, 0)] })
  picky.controller.reconcile()
  const other = picky.token()
  assert.equal(picky.controller.handleUserAction({ type: 'start_timer', token: other, duration_ms: 12345 }).error.code, 'TIMER_DURATION_NOT_APPROVED')
  assert.deepEqual(picky.kinds(), ['OFFERED'])
  assert.equal(picky.view().status, 'VISIBLE')
})

test('[AS32] a report carries only the attributes the user confirmed; an unknown duration stays null', () => {
  const rig = createRig({ candidates: [far(R02, 0)] })
  rig.controller.reconcile()
  const interventionId = rig.state().offer.intervention_id
  const result = rig.controller.handleUserAction({ type: 'report', action_kind: 'walking', attributes: { duration_ms: null, offscreen_confirmed: true } })
  assert.equal(result.ok, true)
  assert.deepEqual(rig.receipts('ACTION_REPORTED')[0], {
    kind: 'ACTION_REPORTED',
    payload: { action_id: result.action_id, action_kind: 'walking', attributes: { duration_ms: null, offscreen_confirmed: true }, intervention_id: interventionId },
    source: 'user_self_report',
    quality: 'self_reported',
  })
  assert.equal(rig.state().status, 'CONFIRMED')
  // 没有当前被提议的行动：不收
  assert.equal(rig.controller.handleUserAction({ type: 'report', action_kind: 'walking', attributes: {} }).error.code, 'ACTION_NOT_OFFERED')

  // 表外的行为与属性：不收——不自动推断远眺或饮水
  const eye = createRig({ candidates: [far(R01, 0)] })
  eye.controller.reconcile()
  assert.equal(eye.controller.handleUserAction({ type: 'report', action_kind: 'drink', attributes: { volume_ml: 200 } }).error.code, 'ACTION_NOT_OFFERED')
  assert.equal(eye.controller.handleUserAction({ type: 'report', action_kind: 'look_away', attributes: { looked_far_confirmed: true, offscreen_confirmed: true } }).error.code, 'ATTRIBUTE_NOT_ACCEPTED')
  assert.equal(eye.controller.handleUserAction({ type: 'report', action_kind: 'look_away', attributes: { looked_far_confirmed: true } }).ok, true)
  assert.deepEqual(eye.receipts('ACTION_REPORTED')[0].payload.attributes, { looked_far_confirmed: true })
  assert.deepEqual(eye.kinds(), ['OFFERED', 'ACTION_REPORTED'])
  // 替代行动只有在用户明确选择时才算
  const alt = createRig({ candidates: [far(R02, 0)] })
  alt.controller.reconcile()
  assert.equal(alt.controller.handleUserAction({ type: 'report', action_kind: 'standing', attributes: { alternative_chosen: true } }).ok, true)
  assert.equal(alt.controller.handleUserAction({ type: 'report', action_kind: 'yoga', attributes: {} }).error.code, 'UNKNOWN_ACTION_KIND')
  // 关闭提示不产生饮水报告
  const water = createRig({ candidates: [far(R04, 0)] })
  water.controller.reconcile()
  water.controller.handleUserAction({ type: 'dismiss', token: water.token() })
  assert.equal(water.kinds('ACTION_REPORTED').length, 0)
  // 没报体积的饮水：体积是 null，不是 0，也不是任何默认杯量
  const drink = createRig({ candidates: [far(R04, 0)] })
  drink.controller.reconcile()
  drink.controller.handleUserAction({ type: 'report', action_kind: 'drink', attributes: { intake_basis: 'direct_drinking_water' } })
  assert.deepEqual(drink.receipts('ACTION_REPORTED')[0].payload.attributes, { intake_basis: 'direct_drinking_water' })
})

test('[AS33] report idempotency and errors: repeated action_id, invalid values, upstream rejection', () => {
  const rig = createRig({ candidates: [far(R02, 0), far(R01, 7200000)] })
  rig.controller.reconcile()
  const first = rig.controller.handleUserAction({ type: 'report', action_kind: 'walking', attributes: { duration_ms: null }, action_id: 'act-1' })
  assert.deepEqual(pick(first, ['ok', 'idempotent', 'action_id']), { ok: true, idempotent: false, action_id: 'act-1' })
  assert.equal(rig.healthPort.actions.size, 1)
  // 界面没收到答复而重试：同一 action_id、同样内容 → 幂等，不重复提交
  const before = rig.healthPort.submitted.length
  assert.deepEqual(
    rig.controller.handleUserAction({ type: 'report', action_kind: 'walking', attributes: { duration_ms: null }, action_id: 'act-1' }),
    { ok: true, accepted: false, idempotent: true, action_id: 'act-1' },
  )
  assert.equal(rig.healthPort.submitted.length, before)
  assert.equal(rig.healthPort.actions.size, 1)
  // 同一 action_id、不同内容：冲突
  assert.equal(rig.controller.handleUserAction({ type: 'report', action_kind: 'walking', attributes: { duration_ms: 5000 }, action_id: 'act-1' }).error.code, 'ACTION_ID_CONFLICT')
  // 关联到别的介入：拒绝
  rig.clock.setMono(300000)
  rig.controller.reconcile()
  assert.equal(rig.controller.handleUserAction({ type: 'report', action_kind: 'look_away', attributes: {}, action_id: 'act-2', intervention_id: 'someone-elses' }).error.code, 'UNKNOWN_INTERVENTION')

  // 无效值：本地拒绝，不送上游
  const water = createRig({ candidates: [far(R04, 0)] })
  water.controller.reconcile()
  const sent = water.healthPort.submitted.length
  assert.equal(water.controller.handleUserAction({ type: 'report', action_kind: 'drink', attributes: { volume_ml: -5, intake_basis: 'direct_drinking_water' } }).error.code, 'BAD_ATTRIBUTE_VALUE')
  assert.equal(water.controller.handleUserAction({ type: 'report', action_kind: 'drink', attributes: { volume_ml: 'lots' } }).error.code, 'BAD_ATTRIBUTE_VALUE')
  assert.equal(water.controller.handleUserAction({ type: 'report', action_kind: 'drink', attributes: { intake_basis: 'tap_or_bottled' } }).error.code, 'BAD_ATTRIBUTE_VALUE')
  assert.equal(water.healthPort.submitted.length, sent)
  // 上游拒绝：不显示为「已记录」
  water.healthPort.reject.ACTION_REPORTED = 'PAUSED_COLLECTION_FORBIDDEN'
  assert.deepEqual(water.controller.handleUserAction({ type: 'report', action_kind: 'drink', attributes: { intake_basis: 'direct_drinking_water' } }), { ok: false, error: { code: 'REPORT_NOT_SAVED' } })
  assert.equal(water.state().status, 'VISIBLE', 'the offer stays open; nothing is marked as recorded')
  assert.ok(water.diagCodes().includes('REPORT_NOT_SAVED'))
})

test('[AS34] after revocation: collection and stale receipts are refused and no observation is reopened', () => {
  const rig = createRig({ candidates: [far(R02, 0)], ack: 'manual' })
  rig.controller.reconcile()
  const token = rig.token()
  rig.contextPort.set({ consent: { work_proxy: false }, modes: { pause: true } })
  rig.healthPort.set({ consent: { work_proxy: false }, modes: { pause: true } })
  rig.controller.reconcile()
  const sent = rig.healthPort.submitted.length
  assert.equal(rig.presenter.acknowledge(token), false, 'the reservation is gone')
  assert.equal(rig.controller.handleUserAction({ type: 'accept', token }).error.code, 'NO_ACTIVE_OFFER')
  assert.equal(rig.controller.handleUserAction({ type: 'report', action_kind: 'walking', attributes: {} }).error.code, 'COLLECTION_PAUSED')
  assert.equal(rig.controller.handleUserAction({ type: 'manual_open' }).ok, false)
  assert.equal(rig.healthPort.submitted.length, sent)
  assert.equal(rig.kinds('SESSION_BEGIN').length, 0)

  // 会话已经结束：不重开
  const ended = createRig({ candidates: [far(R02, 0)] })
  ended.controller.reconcile()
  ended.healthPort.set({ session_active: false })
  ended.controller.reconcile()
  assert.equal(ended.state().offer, null)
  assert.equal(ended.controller.handleUserAction({ type: 'report', action_kind: 'walking', attributes: {} }).error.code, 'SESSION_NOT_ACTIVE')
  assert.equal(ended.controller.handleUserAction({ type: 'manual_open' }).ok, false)
  assert.deepEqual(ended.kinds(), ['OFFERED'])
})

test('[AS35] safe templates and explanations: no invented numbers, facts or sources', () => {
  const guard = companion.SEEDS.templates.guard
  const neutral = (text) => {
    for (const term of [...guard.blame_terms, ...guard.claim_terms]) assert.equal(text.includes(term), false, `${term} in ${text}`)
    assert.equal(/[0-9]/.test(text), false)
  }
  const rig = createRig({ candidates: [far(R02, 0)] })
  rig.controller.reconcile()
  const view = rig.view()
  neutral(view.text)
  // 视图里没有坐姿、饮水、睡眠或任何估计量
  assert.deepEqual(Object.keys(view).filter((key) => /actual|estimated|sitting|gaze|drink|sleep|work_ms/i.test(key)), [])
  // 解释原样来自 Health 的 explain：控制器不增删任何字段
  const why = rig.controller.handleUserAction({ type: 'why' })
  assert.equal(why.ok, true)
  assert.deepEqual(why.explanation, rig.healthPort.explain(far(R02, 0).id))
  assert.deepEqual(why.explanation, rig.controller.explain())
  // 没有可解释的对象：明说，而不是编一个
  const empty = createRig({ candidates: [] })
  assert.deepEqual(empty.controller.handleUserAction({ type: 'why' }), { ok: false, error: { code: 'NOTHING_TO_EXPLAIN' } })
  // 未获批准的 release 候选：不展示，也不为它找一条 prototype 文案
  const unapproved = createRig({ mode: 'release', candidates: [far(R02, 0), candidate(R06, { mode: 'release', release_approved: false })] })
  unapproved.controller.reconcile()
  assert.equal(unapproved.view().state, 'EMPTY')
  assert.equal(unapproved.presenter.log.reserved.length, 0)
})

test('[AS36] copy stays neutral: skipping, not responding and an incomplete timer never blame or score', async () => {
  const guard = companion.SEEDS.templates.guard
  const neutral = (text) => {
    for (const term of [...guard.blame_terms, ...guard.claim_terms]) assert.equal(text.includes(term), false, `${term} in ${text}`)
    assert.equal(/[0-9]/.test(text), false)
  }
  const rig = createRig({ candidates: [far(R02, 0)] })
  rig.controller.reconcile()
  neutral(rig.view().text)
  rig.controller.handleUserAction({ type: 'skip', token: rig.token() })
  assert.equal(rig.view().state, 'ACK')
  assert.equal(rig.view().text, '好呀。')
  neutral(rig.view().text)
  // 无回应：过期，没有文案，也没有指责
  const silent = createRig({ candidates: [far(R02, 0)] })
  silent.controller.reconcile()
  await silent.advance(45000)
  assert.equal(silent.view().state, 'EMPTY')
  assert.equal(silent.presenter.log.hidden.at(-1).reason, 'NO_RESPONSE')
  // 提前停止计时：不记录时长，不算完成
  const early = createRig({ candidates: [far(R02, 0)] })
  early.controller.reconcile()
  const token = early.token()
  early.controller.handleUserAction({ type: 'accept', token })
  early.controller.handleUserAction({ type: 'start_timer', token, duration_ms: 300000 })
  const timerId = early.state().timer.id
  await early.advance(30000)
  early.controller.handleUserAction({ type: 'cancel_timer', token })
  assert.equal(early.view().status, 'TIMER_FINISHED')
  assert.equal(early.view().timer_stopped_early, true)
  assert.equal(early.view().timer, null)
  neutral(early.view().text)
  assert.deepEqual(early.kinds(), ['OFFERED', 'ACCEPTED', 'TIMER_STARTED', 'TIMER_FINISHED'])
  assert.deepEqual(early.receipts('TIMER_FINISHED')[0].payload, { intervention_id: early.state().offer.intervention_id, timer_id: timerId })
  // 视图里没有评分、连续打卡或风险字段
  const keys = Object.keys(early.view()).join(',')
  for (const word of ['score', 'streak', 'risk', 'grade', 'rank', 'shame']) assert.equal(keys.includes(word), false, word)
  // 提前停止后用户仍可自己确认，时长由用户填
  assert.equal(early.controller.handleUserAction({ type: 'report', action_kind: 'walking', attributes: { duration_ms: null } }).ok, true)
  assert.deepEqual(early.receipts('ACTION_REPORTED')[0].payload.attributes, { duration_ms: null })
})

test('[AS37] explicit settings win over defaults and confirmed preferences; skipping is never read as preference', () => {
  const rig = createRig({ candidates: [far(R02, 0)] })
  assert.equal(rig.controller.handleUserAction({ type: 'preference_set', record: explicit('p1', 'snooze_ms', 600000) }).ok, true)
  rig.controller.reconcile()
  rig.controller.handleUserAction({ type: 'snooze', token: rig.token() })
  assert.equal(rig.receipts('SNOOZED')[0].payload.duration_ms, 600000, 'the explicit setting overrides the 300000 default')
  assert.equal(rig.view().resume_at_ms, 600000)
  // 已确认的建议压过默认；显式设置压过已确认的建议；未确认的建议不生效
  assert.equal(companion.resolvePreferences(rig.seeds.policy, [{ id: 's', key: 'snooze_ms', value: 120000, source: 'suggestion', status: 'confirmed' }]).snooze_ms, 120000)
  assert.equal(companion.resolvePreferences(rig.seeds.policy, [
    { id: 's', key: 'snooze_ms', value: 120000, source: 'suggestion', status: 'confirmed' },
    explicit('p1', 'snooze_ms', 600000),
  ]).snooze_ms, 600000)
  assert.equal(companion.resolvePreferences(rig.seeds.policy, [{ id: 's', key: 'snooze_ms', value: 120000, source: 'suggestion', status: 'proposed' }]).snooze_ms, 300000)
  // 越界或未知键：拒绝
  assert.equal(rig.controller.handleUserAction({ type: 'preference_set', record: explicit('p2', 'snooze_ms', 1000) }).error.code, 'PREFERENCE_BAD_VALUE')
  assert.equal(rig.controller.handleUserAction({ type: 'preference_set', record: explicit('p3', 'hydration_merge_opt_in', 'yes') }).error.code, 'PREFERENCE_BAD_VALUE')
  assert.equal(rig.controller.handleUserAction({ type: 'preference_set', record: explicit('p4', 'medical_threshold', 5) }).error.code, 'PREFERENCE_UNKNOWN_KEY')
  assert.equal(rig.controller.handleUserAction({ type: 'preference_set', record: explicit('p5', 'rule_interval', 45, { rule_id: R02 }) }).error.code, 'USE_APPLY_SETTING')
  assert.equal(rig.preferences.size(), 1)

  // 连续跳过三次：不推断任何偏好
  const skips = createRig({ candidates: [far(R02, 0), far(R01, 7200000), far(R04, 14400000)] })
  for (const at of [0, 600000, 1200000]) {
    skips.clock.setMono(at)
    skips.controller.reconcile()
    skips.controller.handleUserAction({ type: 'skip', token: skips.token() })
  }
  assert.equal(skips.presenter.log.reserved.length, 3)
  assert.equal(skips.preferences.size(), 0)
  assert.equal(skips.controller.diagnostics().some((entry) => /PREFERENCE/.test(entry.code)), false)
  assert.equal(companion.resolvePreferences(skips.seeds.policy, skips.preferences.get()).hydration_merge_opt_in, false)
})

function feedbackRig() {
  const registry = { rules: new Map([[R02, { id: R02, parameterByName: { interval: { name: 'interval', value: 30, unit: 'min', product_bounds: [10, 240] } } }]]) }
  const rig = createRig({ candidates: [far(R02, 0)], health: createFakeHealthPort({ candidates: [far(R02, 0)], registry }) })
  for (let i = 0; i < 3; i += 1) rig.controller.handleUserAction({ type: 'feedback', kind: 'too_disruptive', rule_id: R02 })
  return { rig, registry }
}

test('[AS38] three explicit "too disruptive" replies yield one explainable suggestion; nothing changes until the user confirms', () => {
  const below = createRig({ candidates: [far(R02, 0)] })
  for (let i = 0; i < 2; i += 1) below.controller.handleUserAction({ type: 'feedback', kind: 'too_disruptive', rule_id: R02 })
  assert.deepEqual(below.controller.handleUserAction({ type: 'open_settings' }), { ok: true, suggestion: null }, 'below the threshold')
  // 其他种类的「反馈」不收
  assert.equal(below.controller.handleUserAction({ type: 'feedback', kind: 'liked_it', rule_id: R02 }).ok, false)

  const { rig, registry } = feedbackRig()
  const policyBefore = JSON.stringify(rig.seeds.policy)
  const opened = rig.controller.handleUserAction({ type: 'open_settings' })
  assert.equal(opened.ok, true)
  assert.deepEqual(pick(opened.suggestion, ['kind', 'rule_id', 'from_value', 'to_value', 'unit', 'feedback_count']), {
    kind: 'lengthen_interval', rule_id: R02, from_value: 30, to_value: 45, unit: 'min', feedback_count: 3,
  })
  // 建议只在用户自己打开设置时出现，不混进桌宠视图
  assert.equal(JSON.stringify(rig.view()).includes('suggestion'), false)
  // 未确认：不修改任何规则、默认设置或偏好
  assert.equal(rig.healthPort.submitted.filter((item) => item.kind === 'SETTINGS_CHANGED').length, 0)
  assert.equal(registry.rules.get(R02).parameterByName.interval.value, 30)
  assert.equal(JSON.stringify(rig.seeds.policy), policyBefore)
  assert.equal(rig.preferences.size(), 0)
  // 再多的反馈也只有这一条
  for (let i = 0; i < 5; i += 1) rig.controller.handleUserAction({ type: 'feedback', kind: 'too_disruptive', rule_id: R02 })
  assert.equal(rig.controller.handleUserAction({ type: 'open_settings' }).suggestion.id, opened.suggestion.id)
  assert.equal(rig.state().feedback.suggestions_shown, 1)
  assert.equal(rig.state().feedback.too_disruptive, 8)
  // 用户拒绝：什么都不发生，也不会再有第二条
  assert.deepEqual(pick(rig.controller.handleUserAction({ type: 'preference_review', id: opened.suggestion.id, accept: false }), ['ok', 'accepted']), { ok: true, accepted: false })
  assert.equal(rig.state().feedback.suggestion, null)
  assert.equal(rig.healthPort.submitted.filter((item) => item.kind === 'SETTINGS_CHANGED').length, 0)
  for (let i = 0; i < 3; i += 1) rig.controller.handleUserAction({ type: 'feedback', kind: 'too_disruptive', rule_id: R02 })
  assert.equal(rig.controller.handleUserAction({ type: 'open_settings' }).suggestion, null)

  // 用户确认之后：才写入偏好，并作为一次显式的设置变更送上游
  const yes = feedbackRig()
  const suggestion = yes.rig.controller.handleUserAction({ type: 'open_settings' }).suggestion
  assert.deepEqual(pick(yes.rig.controller.handleUserAction({ type: 'preference_review', id: suggestion.id, accept: true }), ['ok', 'accepted', 'applied']), { ok: true, accepted: true, applied: true })
  assert.deepEqual(yes.rig.healthPort.submitted.find((item) => item.kind === 'SETTINGS_CHANGED'), {
    kind: 'SETTINGS_CHANGED', payload: { rules: { [R02]: { overrides: { interval: 45 } } } }, source: 'user_control', quality: 'self_reported',
  })
  assert.equal(yes.rig.preferences.get()[0].status, 'confirmed')
  assert.equal(yes.registry.rules.get(R02).parameterByName.interval.value, 30, 'the reviewed default itself is untouched')
})

test('[AS39] privacy by default: no history or long-term preference persistence; deletion clears derived data', () => {
  const rig = createRig({ candidates: [far(R02, 0)] })
  assert.equal(rig.seeds.policy.defaults.history_opt_in, false)
  assert.equal(rig.seeds.policy.defaults.preference_persistence_opt_in, false)
  assert.equal(companion.resolvePolicy(companion.SEEDS.schedulerPolicy, { preference_persistence_opt_in: true }).ok, false)
  // 没有单独授权：不导出任何偏好
  assert.deepEqual(rig.controller.handleUserAction({ type: 'preference_export' }), { ok: false, error: { code: 'PERSISTENCE_NOT_AUTHORIZED' } })
  assert.equal(rig.preferences.export(), null)
  // 一次完整的流程之后：没有任何历史存储，也没有改动过同意
  rig.controller.reconcile()
  const token = rig.token()
  rig.controller.handleUserAction({ type: 'accept', token })
  rig.controller.handleUserAction({ type: 'start_timer', token, duration_ms: 60000 })
  rig.controller.handleUserAction({ type: 'cancel_timer', token })
  rig.controller.handleUserAction({ type: 'report', action_kind: 'walking', attributes: { duration_ms: 60000 } })
  assert.equal(rig.kinds('CONSENT_CHANGED').length, 0)
  assert.equal(rig.kinds().some((kind) => /HISTORY|STORE|PERSIST/.test(kind)), false)
  assert.equal(rig.preferences.size(), 0)
  assert.equal(rig.controller.handleUserAction({ type: 'preference_export' }).ok, false)
  // 存储端口的导出同样默认关闭，需要单独授权
  rig.preferences.enablePersistence(false)
  assert.equal(rig.preferences.export(), null)

  // 删除历史：派生的建议一并清掉，并经控制路径送上游
  const { rig: derived } = feedbackRig()
  assert.ok(derived.state().feedback.suggestion)
  assert.deepEqual(derived.controller.handleUserAction({ type: 'preference_clear', scope: 'history' }), { ok: true, scope: 'history' })
  assert.equal(derived.state().feedback.suggestion, null)
  assert.equal(derived.state().feedback.too_disruptive, 0)
  assert.deepEqual(derived.receipts('HISTORY_DELETED'), [{ kind: 'HISTORY_DELETED', payload: { scope: 'history' }, source: 'user_control', quality: 'self_reported' }])
  // 全部删除：清空偏好与账本，并让上游进入暂停
  derived.controller.reconcile()
  assert.equal(derived.state().ledger[far(R02, 0).id] !== undefined, true, 'a shown episode has a ledger entry')
  derived.controller.handleUserAction({ type: 'preference_set', record: explicit('p1', 'snooze_ms', 600000) })
  assert.equal(derived.preferences.size(), 1)
  assert.deepEqual(derived.controller.handleUserAction({ type: 'preference_clear', scope: 'all' }), { ok: true, scope: 'all' })
  assert.equal(derived.preferences.size(), 0)
  assert.deepEqual(derived.state().ledger, {})
  assert.equal(derived.receipts('HISTORY_DELETED').at(-1).payload.scope, 'all')
  // 上游拒绝删除：如实报告
  derived.healthPort.reject.HISTORY_DELETED = 'TEST_REJECT'
  assert.equal(derived.controller.handleUserAction({ type: 'preference_clear', scope: 'history' }).error.code, 'HISTORY_DELETE_REJECTED')
})
