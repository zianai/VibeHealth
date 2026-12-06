'use strict'
// AS02–AS23：准入、模式隔离、排序、合并、单槽、可见确认。全部用假端口与虚拟时间，没有真实等待。

const test = require('node:test')
const assert = require('node:assert/strict')
const {
  MIN, SEC, R01, R02, R03S, R03L, R04, R06, candidate, createRig, createFakeHealthPort, companion,
} = require('./helpers.cjs')

function assertNothingShown(rig) {
  assert.equal(rig.presenter.log.reserved.length, 0, 'nothing was reserved')
  assert.deepEqual(rig.kinds(), [], 'no receipt was sent')
  assert.equal(rig.view().state, 'EMPTY')
}

const ackFor = (rig, token, patch = {}) => rig.controller.presenterAck({ token, shown: true, session_id: 's1', channel: 'pet', ...patch })

test('[AS02] only upstream candidates are consumed; the planner never makes its own', () => {
  const rig = createRig({ candidates: [] })
  // 工作代理累计很大，但上游没有给出任何候选
  rig.healthPort.set({ estimated_work_ms: 12 * 60 * MIN, exposure_since_opportunity_ms: 999999999, reinvitation_budget_ms: 999999999 })
  for (const at of [0, 60000, 600000, 3600000]) {
    rig.clock.setMono(at)
    rig.controller.reconcile()
  }
  assertNothingShown(rig)
  assert.deepEqual(rig.healthPort.readSnapshot().candidates, [])
  assert.equal(JSON.stringify(rig.state()).includes('proposal_action'), false)
  assert.equal(JSON.stringify(rig.view()).includes('proposal_action'), false)
  assert.ok(rig.diagCodes().includes('NO_ELIGIBLE_CANDIDATES'))
})

test('[AS03] release review gate: unapproved rules never render and there is no prototype fallback', () => {
  const pending = candidate(R02, { mode: 'release', release_approved: false, offer_eligible: false, suppress_reasons: ['CLINICAL_REVIEW_PENDING'] })
  // 纵深防御：端口即使把它错标成可展示，也不能渲染
  const mislabeled = candidate(R01, { mode: 'release', release_approved: false })
  const rig = createRig({ mode: 'release', candidates: [pending, mislabeled] })
  rig.controller.reconcile()
  assertNothingShown(rig)
  assert.ok(rig.diagCodes().includes('CLINICAL_REVIEW_PENDING'))

  // 触发参数是用户自己设的：可以展示。只走 scheduler 来源，文案与视图里没有任何数字。
  const custom = candidate(R02, { mode: 'release', release_approved: false, userPreference: ['interval'] })
  const shown = createRig({ mode: 'release', candidates: [custom] })
  shown.controller.reconcile()
  assert.equal(shown.view().template_id, 'MOVE')
  assert.equal(/[0-9]/.test(shown.view().text), false)
  assert.equal(shown.view().synthetic, false)
  assert.deepEqual(shown.view().timer_options_ms, [], 'unapproved defaults never become timer options')
  assert.equal(shown.receipts('OFFERED')[0].source, 'scheduler')
  assert.equal(shown.healthPort.submitted.every((item) => item.source !== 'synthetic'), true)
})

test('[AS04] mode isolation: release rejects synthetic candidates and synthetic task hints', () => {
  const rig = createRig({
    mode: 'release',
    candidates: [candidate(R02), candidate(R06)],
    context: { task_hint: { kind: 'running', source: 'synthetic', received_mono_ms: 0, ttl_ms: 120000 } },
  })
  rig.controller.reconcile()
  assertNothingShown(rig)
  assert.ok(rig.diagCodes().includes('SYNTHETIC_IN_RELEASE'))
  assert.ok(rig.diagCodes().includes('MODE_MISMATCH'))
  assert.equal(companion.liveTaskHint(rig.contextPort.readSnapshot(), 'release', 0), null)
  assert.equal(companion.liveTaskHint(rig.contextPort.readSnapshot(), 'prototype', 0).kind, 'running')
})

test('[AS05] candidate freshness: a candidate withdrawn after reserve cancels before display; no OFFERED', () => {
  const rig = createRig({ candidates: [candidate(R02)], ack: 'manual' })
  rig.controller.reconcile()
  const token = rig.token()
  assert.equal(rig.state().offer.status, 'RESERVED')
  // 修订号前进但候选仍然合格：预留保持
  rig.healthPort.set({ revision: 1 })
  rig.controller.reconcile()
  assert.equal(rig.state().offer.reservation_token, token)
  // 上游撤回候选：展示前取消
  rig.healthPort.set({ revision: 2, candidates: [] })
  rig.controller.reconcile()
  assert.equal(rig.state().offer, null)
  assert.equal(rig.presenter.log.hidden.at(-1).token, token)
  assert.ok(['CANDIDATE_INVALID', 'CANDIDATE_NOT_ELIGIBLE'].includes(rig.presenter.log.hidden.at(-1).reason))
  // 迟到的可见确认：撤回并记异常，不发 OFFERED，不占预算
  ackFor(rig, token)
  assert.deepEqual(rig.kinds(), [])
  assert.equal(rig.state().budget.auto_acks.length, 0)
  assert.ok(rig.diagCodes().includes('LATE_ACK_DISPLAYED'))
})

test('[AS07] pause and quit: the gate closes first, timers and late callbacks are cancelled', async () => {
  // 暂停发生在预留之后
  const rig = createRig({ candidates: [candidate(R02)], ack: 'manual' })
  rig.controller.reconcile()
  const token = rig.token()
  rig.contextPort.set({ modes: { pause: true } })
  rig.healthPort.set({ modes: { pause: true } })
  rig.controller.reconcile()
  assert.equal(rig.state().offer, null)
  ackFor(rig, token)
  assert.deepEqual(rig.kinds(), [])

  // 已可见的主动提醒在暂停时撤回；旧令牌的回调与行为收集都被拒绝
  const live = createRig({ candidates: [candidate(R02)] })
  live.controller.reconcile()
  const stale = live.token()
  live.contextPort.set({ modes: { pause: true } })
  live.healthPort.set({ modes: { pause: true } })
  live.controller.reconcile()
  assert.deepEqual(live.kinds(), ['OFFERED', 'CANCELLED'])
  assert.equal(live.receipts('CANCELLED')[0].payload.reason, 'PAUSED')
  assert.equal(live.presenter.isVisible(stale), false)
  assert.equal(live.controller.handleUserAction({ type: 'accept', token: stale }).ok, false)
  assert.equal(live.controller.handleUserAction({ type: 'report', action_kind: 'walking', attributes: {} }).error.code, 'COLLECTION_PAUSED')
  assert.deepEqual(live.kinds(), ['OFFERED', 'CANCELLED'], 'nothing was collected while paused')

  // 退出发生在计时进行中
  const quit = createRig({ candidates: [candidate(R02)] })
  quit.controller.reconcile()
  const t = quit.token()
  quit.controller.handleUserAction({ type: 'accept', token: t })
  quit.controller.handleUserAction({ type: 'start_timer', token: t, duration_ms: 300000 })
  assert.equal(quit.state().timer !== null, true)
  assert.equal(quit.timers.count(), 1)
  quit.controller.stop('quit')
  assert.equal(quit.state().stopped, true)
  assert.equal(quit.state().timer, null)
  assert.equal(quit.timers.count(), 0)
  assert.deepEqual(quit.kinds(), ['OFFERED', 'ACCEPTED', 'TIMER_STARTED', 'CANCELLED'])
  assert.equal(quit.receipts('CANCELLED')[0].payload.reason, 'STOPPED')
  // 晚到的确认、用户操作、计时到点全部丢弃；也不重开会话
  ackFor(quit, t)
  quit.controller.handleUserAction({ type: 'snooze', token: t })
  await quit.advance(600000)
  quit.controller.reconcile()
  assert.deepEqual(quit.kinds(), ['OFFERED', 'ACCEPTED', 'TIMER_STARTED', 'CANCELLED'])
  assert.equal(quit.presenter.log.reserved.length, 1)
  assert.equal(quit.controller.handleUserAction({ type: 'report', action_kind: 'walking', attributes: {} }).error.code, 'STOPPED')
  assert.equal(quit.kinds('SESSION_BEGIN').length, 0)
})

test('[AS08] consent revoked between reserve and ack: immediate retraction, no stale receipt', async () => {
  const rig = createRig({ candidates: [candidate(R02)], ack: 'manual' })
  rig.controller.reconcile()
  const token = rig.token()
  rig.contextPort.set({ consent: { work_proxy: false } })
  rig.healthPort.set({ consent: { work_proxy: false } })
  rig.controller.reconcile()
  assert.equal(rig.state().offer, null)
  ackFor(rig, token)
  assert.deepEqual(rig.kinds(), [])
  assert.equal(rig.presenter.log.hidden.at(-1).token, token)

  // 竞态：展示确认延迟到达，期间撤权。确认到达时预留已经作废。
  const race = createRig({ candidates: [candidate(R02)], ack: 'auto', ackDelayMs: 1000 })
  race.controller.reconcile()
  assert.equal(race.state().offer.status, 'RESERVED')
  await race.advance(500)
  race.contextPort.set({ consent: { work_proxy: false } })
  race.healthPort.set({ consent: { work_proxy: false } })
  race.controller.reconcile()
  assert.equal(race.state().offer, null)
  await race.advance(500)
  assert.deepEqual(race.kinds(), [])
  assert.equal(race.presenter.visibleTokens().length, 0)
  assert.ok(race.diagCodes().includes('LATE_ACK_DISPLAYED'))
})

test('[AS09] locked, suspended, unknown and inactivity-uncertain states never show work reminders', () => {
  const cases = [
    ['LOCKED_OR_SUSPENDED', 'DEVICE_LOCKED_OR_SUSPENDED'],
    ['UNKNOWN', 'DEVICE_STATE_UNKNOWN'],
    ['INACTIVITY_UNCERTAIN', 'INACTIVITY_UNCERTAIN'],
  ]
  for (const [device, reason] of cases) {
    const rig = createRig({ candidates: [candidate(R02), candidate(R01)], context: { device_state: device } })
    rig.controller.reconcile()
    assertNothingShown(rig)
    assert.ok(rig.diagCodes().includes(reason), `${device}: ${reason}`)
  }
  // 睡前计划不走工作代理：无输入不确定期间仍然可以提醒；锁屏 / 未知时不行。
  const windDown = createRig({ candidates: [candidate(R06)], context: { device_state: 'INACTIVITY_UNCERTAIN' } })
  windDown.controller.reconcile()
  assert.equal(windDown.view().template_id, 'WIND_DOWN')
  for (const device of ['LOCKED_OR_SUSPENDED', 'UNKNOWN']) {
    const rig = createRig({ candidates: [candidate(R06)], context: { device_state: device } })
    rig.controller.reconcile()
    assertNothingShown(rig)
  }
  // 任务提示不能降低门槛
  const hinted = createRig({
    candidates: [candidate(R02)],
    context: { device_state: 'INACTIVITY_UNCERTAIN', task_hint: { kind: 'running', source: 'synthetic', received_mono_ms: 0, ttl_ms: 120000 } },
  })
  hinted.controller.reconcile()
  assertNothingShown(hinted)
  // 从不自动完成健康行为
  for (const rig of [windDown, hinted]) assert.equal(rig.kinds('ACTION_REPORTED').length, 0)
})

test('[AS10] quiet + focus stay suppressive until both are off; an active offer is retracted and not replayed', () => {
  const rig = createRig({ candidates: [candidate(R02)], context: { modes: { quiet: true, focus: true }, presentation_suppressed: true } })
  rig.controller.reconcile()
  assertNothingShown(rig)
  assert.ok(rig.diagCodes().includes('QUIET_FOCUS_ACTIVE'))
  rig.contextPort.set({ modes: { focus: false } })
  rig.controller.reconcile()
  assertNothingShown(rig)
  rig.contextPort.set({ modes: { quiet: false }, presentation_suppressed: false })
  rig.controller.reconcile()
  assert.equal(rig.view().template_id, 'MOVE')

  // 展示中的主动提醒在安静打开时撤回；解除后不补发
  const live = createRig({ candidates: [candidate(R02)] })
  live.controller.reconcile()
  const shown = live.token()
  live.contextPort.set({ modes: { quiet: true }, presentation_suppressed: true })
  live.controller.reconcile()
  assert.deepEqual(live.kinds(), ['OFFERED', 'CANCELLED'])
  assert.equal(live.receipts('CANCELLED')[0].payload.reason, 'QUIET_FOCUS_ACTIVE')
  assert.equal(live.presenter.isVisible(shown), false)
  live.contextPort.set({ modes: { quiet: false }, presentation_suppressed: false })
  live.controller.reconcile()
  assert.equal(live.presenter.log.reserved.length, 1, 'not replayed')
  assert.ok(live.diagCodes().includes('EPISODE_CLOSED'))
})

test('[AS11] legacy hidden keeps pause semantics until the user accepts the new semantics', () => {
  const legacy = { quiet_pauses_timing: false, hidden_pauses_timing: true, accepted_new_semantics: false }
  const hidden = { modes: { hidden: true }, legacy_gate: legacy, consent: { notifications: true } }
  const rig = createRig({ candidates: [candidate(R02)], context: hidden })
  rig.controller.reconcile()
  assertNothingShown(rig)
  assert.ok(rig.diagCodes().includes('LEGACY_GATE_ACTIVE'))
  // 用户重新确认新版语义之后：保留隐藏，走托盘渠道
  rig.contextPort.set({ legacy_gate: { ...legacy, accepted_new_semantics: true } })
  rig.controller.reconcile()
  assert.equal(rig.view().channel, 'tray')
  assert.equal(rig.view().template_id, 'MOVE')
})

test('[AS12] one channel: hidden with tray consent uses only the tray; without consent nothing shows', () => {
  const trayOk = { modes: { hidden: true }, consent: { notifications: true } }
  const rig = createRig({ candidates: [candidate(R02)], context: trayOk })
  rig.controller.reconcile()
  assert.equal(rig.view().channel, 'tray')
  assert.equal(rig.presenter.log.reserved.length, 1)
  assert.equal(rig.presenter.log.reserved[0].channel, 'tray')

  // 用户在偏好里关掉托盘：同样不展示
  const off = createRig({ candidates: [candidate(R02)], context: trayOk })
  off.preferences.set({ id: 'p1', key: 'channels.tray', value: false, source: 'explicit', status: 'confirmed', created_at_ms: 0 })
  off.controller.reconcile()
  assertNothingShown(off)
  assert.ok(off.diagCodes().includes('CHANNEL_NOT_AUTHORIZED'))

  // 没有通知授权：抑制
  const none = createRig({ candidates: [candidate(R02)], context: { modes: { hidden: true }, consent: { notifications: false } } })
  none.controller.reconcile()
  assertNothingShown(none)

  // 不隐藏时只用桌宠渠道，即使托盘已授权
  const pet = createRig({ candidates: [candidate(R02)], context: { consent: { notifications: true } } })
  pet.controller.reconcile()
  assert.equal(pet.view().channel, 'pet')
  assert.equal(pet.presenter.log.reserved.length, 1)
})

test('[AS13] the wind-down calendar reminder stands alone and needs synchronized controls', () => {
  const rig = createRig({ candidates: [candidate(R06), candidate(R02)] })
  rig.controller.reconcile()
  assert.deepEqual(rig.view().candidate_ids, [candidate(R06).id])
  assert.equal(rig.view().template_id, 'WIND_DOWN')
  assert.equal(rig.receipts('OFFERED')[0].payload.occurrence_id, 'plan-1@2026-12-04')

  // Health 与 Context 对同意的看法不一致：日历规则不自动展示，其余规则照常
  const drift = createRig({
    candidates: [candidate(R06), candidate(R02)],
    health: createFakeHealthPort({ candidates: [candidate(R06), candidate(R02)], consent: { work_proxy: true, history_opt_in: true, notifications: false } }),
  })
  drift.controller.reconcile()
  assert.deepEqual(drift.view().candidate_ids, [candidate(R02).id])
  assert.equal(drift.view().template_id, 'MOVE')

  // 已处置过的这一次不再展示
  const disposed = createRig({ candidates: [candidate(R06, { offer_eligible: false, suppress_reasons: ['OCCURRENCE_ALREADY_DISPOSED'] })] })
  disposed.controller.reconcile()
  assertNothingShown(disposed)
  // 没有上游校验过的 occurrence：不展示
  const unvalidated = createRig({ candidates: [{ ...candidate(R06), occurrence_id: null, window: null }] })
  unvalidated.controller.reconcile()
  assertNothingShown(unvalidated)
  assert.ok(unvalidated.diagCodes().includes('OCCURRENCE_NOT_VALIDATED'))
})

test('[AS14] deterministic ranking: priority, then first-seen, then IDs, independent of input order', () => {
  const all = [candidate(R01), candidate(R02), candidate(R03S)]
  const forward = createRig({ candidates: all })
  forward.controller.reconcile()
  const backward = createRig({ candidates: [...all].reverse() })
  backward.controller.reconcile()
  assert.deepEqual(backward.view().candidate_ids, forward.view().candidate_ids)
  assert.equal(forward.view().candidate_ids.length, 3)
  assert.equal(forward.state().offer.primary_candidate_id, candidate(R03S).id, 'short break outranks movement and eye')
  assert.equal(forward.view().template_id, 'BREAK_WITH_RELATED')

  // 排序函数的全序
  const { rankCandidates } = companion
  const policy = forward.seeds.policy
  const withId = (id, ruleId) => ({ ...candidate(ruleId || R02), id, rule_id: ruleId || R02 })
  // 同优先级、同首见：按候选 ID
  assert.deepEqual(rankCandidates([withId('b'), withId('a')], { a: 0, b: 0 }, 0, policy).map((item) => item.id), ['a', 'b'])
  // 同优先级：先到期的先
  assert.deepEqual(rankCandidates([withId('a'), withId('b')], { a: 9, b: 4 }, 0, policy).map((item) => item.id), ['b', 'a'])
  // 优先级高于首见
  assert.deepEqual(rankCandidates([withId('early', R01), withId('late', R03L)], { early: 0, late: 5000 }, 0, policy).map((item) => item.id), ['late', 'early'])
  // 日历规则最先，即使更晚才看到
  assert.deepEqual(rankCandidates([withId('work', R03L), withId('cal', R06)], { work: 0, cal: 9000 }, 0, policy).map((item) => item.id), ['cal', 'work'])
  // 等待满 10 分钟的旧候选越级
  assert.deepEqual(rankCandidates([withId('new', R03L), withId('old', R04)], { new: 600000, old: 0 }, 600000, policy).map((item) => item.id), ['old', 'new'])
  // 多个越级者里最老的先
  assert.deepEqual(rankCandidates([withId('y', R04), withId('x', R01)], { y: 300000, x: 0 }, 600000, policy).map((item) => item.id), ['x', 'y'])
})

test('[AS15] waiting fairness: a starved non-calendar candidate is promoted; blocking reasons are not bypassed', () => {
  // 候选随时间陆续到期：t=0 / 600000 / 1200000 三次展示用完滚动预算；
  // t=1500000 冷却结束时饮水提醒到期但排不上；t=3600000 预算空出，同时一条优先级更高的用眼提醒也到期。
  const build = ({ hydrationAt, eyeAt, hydrationEligible = true }) => {
    const rig = createRig({ candidates: [] })
    const appearances = new Map([[0, [candidate(R03L)]], [600000, [candidate(R03S)]], [1200000, [candidate(R02)]]])
    const add = (at, item) => appearances.set(at, [...(appearances.get(at) || []), item])
    const hydration = candidate(R04, { due: hydrationAt })
    add(hydrationAt, hydrationEligible ? hydration : { ...hydration, offer_eligible: false, suppress_reasons: ['SAFETY_FLUID_RESTRICTION'] })
    add(eyeAt, candidate(R01, { due: eyeAt }))
    return { rig, steps: [...appearances.entries()].sort((a, b) => a[0] - b[0]) }
  }
  const drive = (rig, steps, { pauseAt = null } = {}) => {
    const offered = []
    let seen = []
    for (const [at, added] of steps) {
      seen = [...seen, ...added]
      rig.clock.setMono(at)
      rig.healthPort.set({ candidates: seen })
      if (pauseAt !== null && at >= pauseAt) {
        rig.contextPort.set({ modes: { pause: true } })
        rig.healthPort.set({ modes: { pause: true } })
      }
      rig.controller.reconcile()
      if (rig.state().offer) {
        offered.push({ primary: rig.state().offer.primary_candidate_id, reasons: [...rig.state().offer.reason_codes] })
        rig.controller.handleUserAction({ type: 'skip', token: rig.token() })
      }
    }
    return offered
  }
  const ids = (offered) => offered.map((item) => item.primary)

  // 饮水提醒从 1500000 起一直合格却排不上：预算空出时它先于刚到期的用眼提醒
  const starved = build({ hydrationAt: 1500000, eyeAt: 3600000 })
  const offered = drive(starved.rig, starved.steps)
  assert.deepEqual(ids(offered), [candidate(R03L).id, candidate(R03S).id, candidate(R02).id, candidate(R04, { due: 1500000 }).id])
  assert.deepEqual(offered[3].reasons, ['ELIGIBLE_CURRENT', 'AGING_PROMOTED'])
  // 滚动窗口：t=0 的那一次已经滑出 60 分钟窗口，账本里只剩三次
  assert.deepEqual(starved.rig.state().budget.auto_acks, [600000, 1200000, 3600000])
  assert.ok(starved.rig.controller.diagnostics().some((entry) => entry.code === 'BUDGET_EXHAUSTED'), 'it really was the budget that held it back')

  // 对照：饮水提醒不是更早被看到的——按优先级，用眼提醒先
  const control = build({ hydrationAt: 3600000, eyeAt: 3600000 })
  assert.deepEqual(ids(drive(control.rig, control.steps)), [candidate(R03L).id, candidate(R03S).id, candidate(R02).id, candidate(R01, { due: 3600000 }).id])

  // 越级不越过任何门槛：暂停时什么都不发
  const paused = build({ hydrationAt: 1500000, eyeAt: 3600000 })
  assert.deepEqual(ids(drive(paused.rig, paused.steps, { pauseAt: 3600000 })), [candidate(R03L).id, candidate(R03S).id, candidate(R02).id])
  assert.ok(paused.rig.diagCodes().includes('PAUSED'))
  // 候选不合格：等待再久也不发
  const ineligible = build({ hydrationAt: 1500000, eyeAt: 3600000, hydrationEligible: false })
  assert.deepEqual(ids(drive(ineligible.rig, ineligible.steps)), [candidate(R03L).id, candidate(R03S).id, candidate(R02).id, candidate(R01, { due: 3600000 }).id])
})

test('[AS16] compatible merge: movement + eye with a 300000ms due gap become one reminder naming both goals', () => {
  const rig = createRig({ candidates: [candidate(R02, { due: 0 }), candidate(R01, { due: 300000 })] })
  rig.controller.reconcile()
  assert.equal(rig.presenter.log.reserved.length, 1)
  assert.deepEqual(rig.view().candidate_ids, [candidate(R01, { due: 300000 }).id, candidate(R02).id])
  assert.equal(rig.view().template_id, 'MOVE_WITH_EYE')
  assert.equal(rig.view().text, '起来走走，顺便看看远处吧。')
  assert.deepEqual(rig.state().offer.reason_codes, ['ELIGIBLE_CURRENT', 'MERGED_COMPATIBLE'])
  assert.deepEqual(rig.kinds(), ['OFFERED'])
  assert.deepEqual(rig.receipts('OFFERED')[0].payload.candidate_ids, [candidate(R01, { due: 300000 }).id, candidate(R02).id])
  // 合并不改变结果：Health 仍按每条规则各自判定。这里只有一条介入、两个候选 ID。
  assert.equal(rig.kinds('ACTION_REPORTED').length, 0)
})

test('[AS17] merge boundary: a 300001ms gap does not merge, and a future due is never predicted or awaited', () => {
  const split = createRig({ candidates: [candidate(R02, { due: 0 }), candidate(R01, { due: 300001 })] })
  split.controller.reconcile()
  assert.deepEqual(split.view().candidate_ids, [candidate(R02).id])
  assert.equal(split.view().template_id, 'MOVE')

  // 只有 R01 当前到期，另一条规则将来才到期：立刻预留，不等待、不推算
  const solo = createRig({ candidates: [candidate(R01)] })
  solo.controller.reconcile()
  assert.equal(solo.presenter.log.reserved.length, 1, 'reserved synchronously')
  assert.deepEqual(solo.view().candidate_ids, [candidate(R01).id])
  assert.deepEqual(solo.timers.pending().map((item) => item.at), [45000], 'only the response timer is armed')
  // 到期时间缺失：不猜测，按不可合并处理
  const unknown = createRig({ candidates: [{ ...candidate(R02), due_at_utc: null }, candidate(R01)] })
  unknown.controller.reconcile()
  assert.deepEqual(unknown.view().candidate_ids, [candidate(R02).id])
})

test('[AS18] merge cap and conflicts: at most three candidates, and nothing is attached to a reserved offer', () => {
  const rig = createRig({ candidates: [candidate(R03L), candidate(R03S), candidate(R02), candidate(R01)] })
  rig.controller.reconcile()
  assert.equal(rig.view().candidate_ids.length, 3)
  assert.equal(rig.state().offer.primary_candidate_id, candidate(R03L).id)
  assert.equal(rig.view().candidate_ids.includes(candidate(R01).id), false, 'the fourth stays upstream')
  assert.equal(rig.view().template_id, 'BREAK_WITH_RELATED')
  // 预留期间又有一条到期：不附加到既有预留
  const awaiting = createRig({ candidates: [candidate(R03L), candidate(R03S)], ack: 'manual' })
  awaiting.controller.reconcile()
  const before = [...awaiting.state().offer.candidate_ids]
  awaiting.healthPort.set({ revision: 1, candidates: [candidate(R03L), candidate(R03S), candidate(R02)] })
  awaiting.controller.reconcile()
  assert.deepEqual([...awaiting.state().offer.candidate_ids], before)
  assert.equal(awaiting.state().offer.status, 'RESERVED')
  assert.equal(awaiting.presenter.log.reserved.length, 1, 'no second reservation while the slot is held')
  // 同一规则两个 episode：不猜权威，整条规则暂不展示
  const conflict = createRig({ candidates: [candidate(R02), candidate(R02, { episode: 1 })] })
  conflict.controller.reconcile()
  assertNothingShown(conflict)
  assert.ok(conflict.diagCodes().includes('RULE_EPISODE_CONFLICT'))
})

test('[AS19] hydration merge needs an explicit opt-in and never produces a dose', () => {
  const both = () => [candidate(R02), candidate(R04, { due: 120000 })]
  // 默认：饮水独立，先发给优先级更高的活动提醒
  const off = createRig({ candidates: both() })
  off.controller.reconcile()
  assert.deepEqual(off.view().candidate_ids, [candidate(R02).id])
  assert.equal(off.view().secondary_text, null)
  assert.equal(off.seeds.policy.defaults.hydration_merge_opt_in, false)
  // 用户选择之后：饮水作为附加提示挂在活动提醒上
  const on = createRig({ candidates: both(), policyOverrides: { hydration_merge_opt_in: true } })
  on.controller.reconcile()
  assert.deepEqual(on.view().candidate_ids, [candidate(R02).id, candidate(R04, { due: 120000 }).id])
  assert.equal(on.view().template_id, 'MOVE')
  assert.equal(on.view().secondary_template_id, 'WITH_WATER_OPTION')
  assert.equal(on.view().secondary_text, '如果水杯在手边，也可以喝几口。')
  assert.deepEqual(on.state().offer.reason_codes, ['ELIGIBLE_CURRENT', 'HYDRATION_OPT_IN'])
  // 不带动量：两行文案里没有任何毫升数或数字，回执里也只有候选与介入 ID
  assert.equal(/ml|毫升|[0-9]/.test(on.view().text + on.view().secondary_text), false)
  assert.deepEqual(Object.keys(on.receipts('OFFERED')[0].payload).sort(), ['candidate_ids', 'intervention_id'])
  // 显式偏好与策略开关等价
  const pref = createRig({ candidates: both() })
  pref.preferences.set({ id: 'p1', key: 'hydration_merge_opt_in', value: true, source: 'explicit', status: 'confirmed', created_at_ms: 0 })
  pref.controller.reconcile()
  assert.deepEqual(pref.view().candidate_ids, [candidate(R02).id, candidate(R04, { due: 120000 }).id])
  // 饮水从不挂到睡前计划上
  const night = createRig({ candidates: [candidate(R06), candidate(R04)], policyOverrides: { hydration_merge_opt_in: true } })
  night.controller.reconcile()
  assert.deepEqual(night.view().candidate_ids, [candidate(R06).id])
})

test('[AS20] single slot: concurrent reconciles yield one reservation, one timer and one channel', () => {
  const rig = createRig({ candidates: [candidate(R02), candidate(R01, { due: 7200000 })] })
  rig.controller.reconcile()
  rig.controller.reconcile()
  assert.equal(rig.presenter.log.reserved.length, 1)
  assert.ok(rig.timers.count() <= 1, 'at most one timer armed')
  assert.equal(rig.view().channel, 'pet')
  // 槽未关闭时，新到期的候选不会得到第二条预留
  rig.healthPort.set({ candidates: [candidate(R02), candidate(R01, { due: 7200000 }), candidate(R04, { due: 14400000 })] })
  rig.controller.reconcile()
  assert.equal(rig.presenter.log.reserved.length, 1)
  assert.equal(rig.presenter.visibleTokens().length, 1)
})

test('[AS21] only a real display produces OFFERED: declined, mismatched or missing acks retract with no receipt', async () => {
  const declined = createRig({ candidates: [candidate(R02)], ack: 'reject' })
  declined.controller.reconcile()
  assert.deepEqual(declined.kinds(), [])
  assert.equal(declined.state().offer, null)
  assert.equal(declined.state().budget.auto_acks.length, 0)
  assert.deepEqual(declined.presenter.log.hidden.map((item) => item.reason), ['PLATFORM_GATE_CLOSED'])

  // 确认超时 2000ms
  const silent = createRig({ candidates: [candidate(R02)], ack: 'none' })
  silent.controller.reconcile()
  assert.equal(silent.state().offer.status, 'RESERVED')
  await silent.advance(1999)
  assert.equal(silent.state().offer.status, 'RESERVED')
  await silent.advance(1)
  assert.equal(silent.state().offer, null)
  assert.deepEqual(silent.kinds(), [])
  assert.equal(silent.presenter.log.hidden.at(-1).reason, 'ACK_TIMEOUT')
  // 不自动重试同一 episode
  silent.controller.reconcile()
  await silent.advance(600000)
  silent.controller.reconcile()
  assert.equal(silent.presenter.log.reserved.length, 1)
  assert.equal(silent.state().ledger[candidate(R02).id].delivery_failed, true)

  // 呈现层抛错：同样不发 OFFERED
  const broken = createRig({ candidates: [candidate(R02)], ack: 'throw' })
  broken.controller.reconcile()
  assert.deepEqual(broken.kinds(), [])
  assert.equal(broken.state().offer, null)
  assert.ok(broken.diagCodes().includes('PRESENTER_ERROR'))

  // 对不上号的确认（令牌 / 渠道 / 会话）都不算数
  for (const ack of ['wrong-token', 'wrong-channel', 'wrong-session']) {
    const rig = createRig({ candidates: [candidate(R02)], ack })
    rig.controller.reconcile()
    assert.deepEqual(rig.kinds(), [], ack)
    assert.equal(rig.state().offer, null, ack)
    assert.equal(rig.presenter.visibleTokens().length, 0, ack)
  }
})

test('[AS22] a repeated visible ack is idempotent: one OFFERED and one budget count', () => {
  const rig = createRig({ candidates: [candidate(R02)], ack: 'manual' })
  rig.controller.reconcile()
  const token = rig.token()
  assert.equal(rig.presenter.acknowledge(token), true)
  ackFor(rig, token)
  ackFor(rig, token, { monotonic_ms: 10 })
  assert.deepEqual(rig.kinds(), ['OFFERED'])
  assert.equal(rig.state().budget.auto_acks.length, 1)
  assert.equal(rig.state().counters.automatic_visible, 1)
  assert.equal(rig.presenter.log.hidden.length, 0)
  assert.ok(rig.diagCodes().includes('DUPLICATE_ACK_IGNORED'))
})

test('[AS23] a downstream rejection of OFFERED retracts the offer and blocks automation until an explicit resync', async () => {
  const candidates = [candidate(R02), candidate(R01, { due: 7200000 }), candidate(R04, { due: 14400000 })]
  const rig = createRig({ candidates, health: createFakeHealthPort({ candidates, reject: { OFFERED: 'TEST_REJECT' } }) })
  rig.controller.reconcile()
  assert.equal(rig.state().offer, null)
  assert.equal(rig.view().state, 'EMPTY')
  assert.equal(rig.presenter.log.hidden.at(-1).reason, 'DOWNSTREAM_REJECTED')
  assert.equal(rig.state().budget.auto_blocked, true)
  assert.ok(rig.diagCodes().includes('DOWNSTREAM_REJECTED'))
  // 之后即使有新候选、冷却也过了，仍不自动展示
  await rig.advance(600000)
  rig.controller.reconcile()
  assert.equal(rig.presenter.log.reserved.length, 1)
  assert.ok(rig.diagCodes().includes('AUTO_BLOCKED_UNTIL_RESYNC'))
  // 显式 resync 之后恢复（下游也恢复正常）。被回绝的那一集从未到达上游，resync 就是有意重来的新条件。
  delete rig.healthPort.reject.OFFERED
  assert.equal(rig.controller.resync().ok, true)
  assert.equal(rig.state().budget.auto_blocked, false)
  assert.equal(rig.view().state, 'OFFER')
  assert.deepEqual(rig.receipts('OFFERED').map((item) => item.payload.candidate_ids), [[candidate(R02).id], [candidate(R02).id]])
})
