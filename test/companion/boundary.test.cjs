'use strict'
// 边界与性质：预算窗口、冷却、TTL、推迟、合并窗口、防饥饿阈值的精确边界；
// 以及在任意用户操作序列上必须始终成立的不变量。全部虚拟时间。

const test = require('node:test')
const assert = require('node:assert/strict')
const { MIN, SEC, R01, R02, R03S, R03L, R04, R06, candidate, createRig, companion } = require('./helpers.cjs')

const far = (rule, due) => candidate(rule, { due })

test('budget boundaries: startup cooldown, flow cooldown and the rolling window flip exactly at their limits', () => {
  const policy = companion.loadSeeds().policy
  const fresh = companion.createBudget(1000)
  assert.equal(companion.budgetVerdict(fresh, { now: 1000 + 299999, policy }).reason, 'STARTUP_COOLDOWN')
  assert.equal(companion.budgetVerdict(fresh, { now: 1000 + 300000, policy }).allowed, true)
  companion.noteFlowEnd(fresh, 100000, 300000)
  assert.equal(companion.budgetVerdict(fresh, { now: 399999, policy }).reason, 'COOLDOWN')
  assert.equal(companion.budgetVerdict(fresh, { now: 400000, policy }).allowed, true)
  const budget = companion.createBudget(0)
  for (const at of [0, 600000, 1200000]) companion.noteAutoAck(budget, at, 3600000)
  assert.equal(companion.rollingAckCount(budget, 3599999, 3600000), 3)
  assert.equal(companion.rollingAckCount(budget, 3600000, 3600000), 2, 'the first ack leaves the window exactly one window later')
  assert.equal(companion.budgetVerdict(budget, { now: 3599999, policy }).reason, 'BUDGET_EXHAUSTED')
  assert.equal(companion.budgetVerdict(budget, { now: 3600000, policy }).allowed, true)
  // 三次确认挤在窗口末端：同样只算三次
  const burst = companion.createBudget(0)
  for (const at of [3599999, 3599999, 3599999, 3600000]) companion.noteAutoAck(burst, at, 3600000)
  assert.equal(companion.rollingAckCount(burst, 3600000, 3600000), 4, 'bookkeeping is exact; the fourth is what the verdict must refuse')
  assert.equal(companion.budgetVerdict(burst, { now: 3600000, policy }).reason, 'BUDGET_EXHAUSTED')
  // 封锁优先于一切
  assert.equal(companion.budgetVerdict(fresh, { now: 10 ** 9, policy, autoBlocked: true }).reason, 'AUTO_BLOCKED_UNTIL_RESYNC')
})

test('response window: 44999ms idle is still visible, 45000ms expires; accepting restarts the window', async () => {
  const idle = createRig({ candidates: [far(R02, 0)] })
  idle.controller.reconcile()
  await idle.advance(44999)
  assert.equal(idle.state().offer.status, 'VISIBLE')
  assert.deepEqual(idle.timers.pending().map((item) => item.at), [45000])
  await idle.advance(1)
  assert.equal(idle.state().status, 'EXPIRED')

  const accepted = createRig({ candidates: [far(R02, 0)] })
  accepted.controller.reconcile()
  await accepted.advance(40000)
  accepted.controller.handleUserAction({ type: 'accept', token: accepted.token() })
  await accepted.advance(44999)
  assert.equal(accepted.state().offer.status, 'ACCEPTED', 'the window restarts on accept')
  await accepted.advance(1)
  assert.equal(accepted.state().status, 'CLOSED')
  assert.deepEqual(accepted.receipts('CANCELLED').map((item) => item.payload.reason), ['no_response'])
})

test('ack timeout: the reservation lives 1999ms and is retracted at 2000ms', async () => {
  const rig = createRig({ candidates: [far(R02, 0)], ack: 'manual' })
  rig.controller.reconcile()
  assert.deepEqual(rig.timers.pending().map((item) => item.at), [2000])
  await rig.advance(1999)
  assert.equal(rig.state().offer.status, 'RESERVED')
  await rig.advance(1)
  assert.equal(rig.state().offer, null)
  assert.equal(rig.timers.count(), 0)
  // 边界上才到的合法确认已经太晚：撤回，不发 OFFERED
  const edge = createRig({ candidates: [far(R02, 0)], ack: 'manual' })
  edge.controller.reconcile()
  const token = edge.token()
  await edge.advance(2000)
  edge.controller.presenterAck({ token, shown: true, session_id: 's1', channel: 'pet' })
  assert.deepEqual(edge.kinds(), [])
})

test('snooze bounds: 60000 and 3600000 are accepted, one millisecond beyond either is not', () => {
  for (const [duration, ok] of [[60000, true], [3600000, true], [59999, false], [3600001, false], [0, false], [-1, false], [300000.5, false], ['soon', false]]) {
    const rig = createRig({ candidates: [far(R02, 0)] })
    rig.controller.reconcile()
    const result = rig.controller.handleUserAction({ type: 'snooze', token: rig.token(), duration_ms: duration })
    assert.equal(result.ok, ok, String(duration))
    assert.equal(rig.receipts('SNOOZED').length, ok ? 1 : 0)
    if (ok) assert.equal(rig.receipts('SNOOZED')[0].payload.duration_ms, duration)
    else assert.equal(rig.state().offer.status, 'VISIBLE', 'a rejected snooze leaves the offer untouched')
  }
})

test('merge window: 300000ms merges, 300001ms does not; a missing due time never merges', () => {
  const merge = (dueA, dueB) => companion.buildBundle({
    primary: far(R02, dueA),
    admitted: [far(R02, dueA), far(R01, dueB)],
    firstSeen: {},
    now: 0,
    policy: companion.loadSeeds().policy,
  }).candidate_ids.length
  assert.equal(merge(0, 0), 2)
  assert.equal(merge(0, 300000), 2)
  assert.equal(merge(300000, 0), 2, 'the gap is symmetric')
  assert.equal(merge(0, 300001), 1)
  assert.equal(companion.buildBundle({
    primary: far(R02, 0), admitted: [far(R02, 0), { ...far(R01, 0), due_at_utc: null }], firstSeen: {}, now: 0, policy: companion.loadSeeds().policy,
  }).candidate_ids.length, 1)
  // 不兼容的组合永不合并
  const policy = companion.loadSeeds().policy
  assert.equal(companion.buildBundle({ primary: far(R06, 0), admitted: [far(R06, 0), far(R02, 0)], firstSeen: {}, now: 0, policy }).candidate_ids.length, 1)
  assert.equal(companion.buildBundle({ primary: far(R02, 0), admitted: [far(R02, 0), far(R04, 0)], firstSeen: {}, now: 0, policy }).candidate_ids.length, 1)
})

test('aging threshold: promotion happens exactly at aging_ms', () => {
  const policy = companion.loadSeeds().policy
  const aged = { ...far(R04, 0), id: 'old' }
  const fresh = { ...far(R03L, 0), id: 'new' }
  assert.deepEqual(companion.rankCandidates([fresh, aged], { old: 0, new: 599999 }, 599999, policy).map((item) => item.id), ['new', 'old'])
  assert.deepEqual(companion.rankCandidates([fresh, aged], { old: 0, new: 600000 }, 600000, policy).map((item) => item.id), ['old', 'new'])
})

function permutations(items) {
  if (items.length <= 1) return [items]
  const out = []
  for (let index = 0; index < items.length; index += 1) {
    const rest = items.slice(0, index).concat(items.slice(index + 1))
    for (const tail of permutations(rest)) out.push([items[index], ...tail])
  }
  return out
}

test('ranking is a total order: every permutation of the same candidates gives the same sequence', () => {
  const policy = companion.loadSeeds().policy
  const items = [far(R01, 0), far(R02, 0), far(R03S, 0), far(R03L, 0), far(R04, 0), far(R06, 0)]
  for (const [spread, now] of [[0, 0], [137000, 1000000], [900000, 3000000]]) {
    const seen = Object.fromEntries(items.map((item, index) => [item.id, index * spread]))
    const expected = companion.rankCandidates(items, seen, now, policy).map((item) => item.id)
    assert.equal(expected.length, items.length)
    for (const permutation of permutations(items)) {
      assert.deepEqual(companion.rankCandidates(permutation, seen, now, policy).map((item) => item.id), expected)
    }
  }
})

// 一段确定性的伪随机操作序列；同样的种子必须给出同样的轨迹。
function randomRun(seed, { withSessionSwitches = false } = {}) {
  let state = seed
  const random = () => { state = (state * 1664525 + 1013904223) >>> 0; return state / 2 ** 32 }
  const transcript = []
  const rigPromise = (async () => {
    const rig = createRig({ candidates: [far(R02, 0), far(R01, 7200000), far(R04, 14400000), far(R03S, 21600000)] })
    const offered = new Map()
    const reported = []
    let offeredCount = 0
    for (let step = 0; step < 160; step += 1) {
      await rig.advance(Math.floor(random() * 120000))
      if (random() < 0.4) rig.controller.reconcile()
      const offer = rig.state().offer
      if (offer) {
        const stale = random() < 0.25
        const token = stale ? 'a-token-from-last-week' : offer.reservation_token
        const type = ['accept', 'snooze', 'skip', 'dismiss'][Math.floor(random() * 4)]
        const result = rig.controller.handleUserAction({
          type, token, duration_ms: random() < 0.2 ? 12345 : undefined, scope: random() < 0.2 ? 'today' : undefined,
        })
        transcript.push(`${type}:${result.ok}`)
        if (random() < 0.2) rig.controller.presenterAck({ token: offer.reservation_token, shown: true, session_id: 's1', channel: 'pet' })
        if (rig.state().offer && rig.state().offer.status === 'ACCEPTED' && random() < 0.7) {
          const started = rig.controller.handleUserAction({ type: 'start_timer', token: rig.token(), duration_ms: random() < 0.2 ? 999 : rig.state().offer.timer_options_ms[0] })
          transcript.push(`timer:${started.ok}`)
        }
        if (random() < 0.3) {
          const report = rig.controller.handleUserAction({ type: 'report', action_kind: 'walking', attributes: random() < 0.5 ? { duration_ms: null } : { volume_ml: -1 } })
          transcript.push(`report:${report.ok}`)
          if (report.ok) reported.push(report.action_id)
        }
        if (rig.state().timer && random() < 0.15) rig.controller.handleUserAction({ type: 'cancel_timer', token: rig.token() })
      } else if (random() < 0.1) {
        transcript.push(`manual:${rig.controller.handleUserAction({ type: 'manual_open' }).ok}`)
      }
      if (withSessionSwitches && random() < 0.03) {
        const session = `s${step}`
        rig.healthPort.set({ session_id: session, candidates: [far(R02, 0), far(R01, 7200000)].map((item) => ({ ...item, id: item.id.replace('/s1/', `/${session}/`) })) })
        rig.controller.reconcile()
      }
      if (random() < 0.1) rig.controller.handleUserAction({ type: 'feedback', kind: 'too_disruptive', rule_id: R02 })
      // —— 不变量 ——
      const current = rig.state()
      assert.ok(rig.timers.count() <= 1, 'at most one armed timer')
      assert.ok(rig.presenter.visibleTokens().length <= 1, 'at most one visible token')
      assert.ok(!(current.offer && current.manual), 'never both an offer and a manual view')
      assert.ok(current.status !== 'RESERVED' || current.ack_deadline_ms !== null)
      // 只核对这一步新增的回执
      for (const entry of rig.receipts('OFFERED').slice(offeredCount)) {
        offered.set(entry.payload.intervention_id, (offered.get(entry.payload.intervention_id) || 0) + 1)
        assert.equal(offered.get(entry.payload.intervention_id), 1, 'at most one OFFERED per intervention')
      }
      offeredCount = rig.receipts('OFFERED').length
      const acks = current.budget.auto_acks
      for (const at of acks) assert.ok(acks.filter((time) => time > at - 3600000 && time <= at).length <= 3, 'at most three automatic offers per rolling hour')
      assert.equal(rig.healthPort.rejected.length, 0, `the upstream never rejects a companion receipt: ${rig.healthPort.rejected}`)
    }
    assert.equal(rig.receipts('ACTION_REPORTED').length, reported.length, 'no ACTION_REPORTED without an explicit accepted report')
    assert.equal(rig.state().budget.auto_blocked, false)
    transcript.push(`end:${rig.state().status}:${rig.receipts().length}`)
    return transcript
  })()
  return { transcriptPromise: rigPromise, nextSeed: state }
}

test('property: arbitrary user operation sequences keep every scheduler invariant', async () => {
  for (const seed of [20261204, 7, 424242]) {
    const first = await randomRun(seed).transcriptPromise
    // 同样的种子 → 同样的轨迹（确定性）
    assert.deepEqual(await randomRun(seed).transcriptPromise, first)
    // 中途换观测段也一样成立
    await randomRun(seed + 1, { withSessionSwitches: true }).transcriptPromise
  }
})

test('property: an offer is only ever visible after a real display, in every mode of the fake presenter', async () => {
  for (const ack of ['auto', 'reject', 'none', 'throw', 'wrong-token', 'wrong-channel', 'wrong-session']) {
    for (let seed = 1; seed <= 6; seed += 1) {
      const rig = createRig({ candidates: [far(R02, 0), far(R01, 7200000)], ack, ackDelayMs: seed * 700 })
      for (let step = 0; step < 12; step += 1) {
        rig.controller.reconcile()
        await rig.advance(5000)
        const visible = rig.presenter.visibleTokens()
        const offer = rig.state().offer
        assert.ok(visible.length <= 1)
        if (visible.length === 1) assert.equal(offer !== null && offer.status !== 'RESERVED', true, `${ack}: visible implies acknowledged`)
      }
      if (ack !== 'auto') assert.deepEqual(rig.kinds(), [], `${ack}: nothing reaches the upstream`)
      assert.equal(rig.healthPort.rejected.length, 0)
    }
  }
})
